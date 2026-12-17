package com.xpertiflow.evaluaciones.application.banco;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.xpertiflow.evaluaciones.api.dto.banco.CargaBancoResponseDto;
import com.xpertiflow.evaluaciones.api.dto.ConfiguracionEvaluacionesDto;
import com.xpertiflow.evaluaciones.application.ConfiguracionEvaluacionesService;
import com.xpertiflow.evaluaciones.application.RolExamenService;
import com.xpertiflow.evaluaciones.application.HistorialVerificacionService;
import com.xpertiflow.evaluaciones.domain.repository.VerificacionExamenRepository;
import com.xpertiflow.evaluaciones.domain.repository.AuditoriaVerificacionRepository;
import com.xpertiflow.evaluaciones.domain.entity.BancoPreguntas;
import com.xpertiflow.evaluaciones.domain.entity.Reactivo;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import com.xpertiflow.evaluaciones.domain.enums.TipoParcial;
import com.xpertiflow.evaluaciones.domain.repository.BancoPreguntasRepository;
import com.xpertiflow.evaluaciones.domain.repository.ReactivoRepository;
import com.xpertiflow.evaluaciones.domain.repository.RolExamenRepository;
import com.xpertiflow.evaluaciones.security.BancoCifradoService;
import com.xpertiflow.evaluaciones.security.BancoEncryptedPayload;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BancoPreguntasServiceTest {

    @Mock
    private BancoPreguntasRepository bancoRepository;
    @Mock
    private ReactivoRepository reactivoRepository;
    @Mock
    private RolExamenRepository rolRepository;
    @Mock
    private RolExamenService rolExamenService;
    @Mock
    private BancoCifradoService cifradoService;
    @Mock
    private VerificacionExamenRepository verificacionRepository;
    @Mock
    private AuditoriaVerificacionRepository auditoriaVerificacionRepository;
    @Mock
    private HistorialVerificacionService historialVerificacionService;
    @Mock
    private ConfiguracionEvaluacionesService configuracionEvaluacionesService;

    private BancoPreguntasService service;
    private RolExamen rol;

    @BeforeEach
    void setUp() {
        service = new BancoPreguntasService(
                bancoRepository,
                reactivoRepository,
                rolRepository,
                rolExamenService,
                new ObjectMapper(),
                cifradoService,
                verificacionRepository,
                auditoriaVerificacionRepository,
                historialVerificacionService,
                configuracionEvaluacionesService);
        ConfiguracionEvaluacionesDto configDto = new ConfiguracionEvaluacionesDto();
        configDto.setValidarCuotasGrupos(false);
        lenient().when(configuracionEvaluacionesService.obtener()).thenReturn(configDto);
        lenient().when(cifradoService.cifrarJson(any(), anyString())).thenReturn(BancoEncryptedPayload.builder()
                .ciphertext("ciphertext")
                .nonce("nonce")
                .wrappedDataKey("vault:v1:wrapped")
                .keyReference("sea-banco-kek")
                .keyVersion("1")
                .algorithm(BancoCifradoService.ALGORITHM)
                .build());
        rol = RolExamen.builder()
                .id("ROL-BANCO-001")
                .materiaCodigo("PRD-314")
                .materiaNombre("Prótesis Dental")
                .grupo("TA-01")
                .tipoParcial(TipoParcial.PRIMER_PARCIAL)
                .docenteNombre("Docente Oficial")
                .estadoFlujo(EstadoFlujo.PROGRAMADO)
                .build();
        lenient().when(rolExamenService.resolverNombreDocenteOficial(rol)).thenReturn("Docente SEA");
    }

    @Test
    void cargaValidaPersisteBancoSesentaReactivosYValidaElRol() throws Exception {
        MockMultipartFile archivo = crearExcel(60);
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isTrue();
        assertThat(respuesta.getRolExamenId()).isEqualTo(rol.getId());
        assertThat(respuesta.getTotalReactivos()).isEqualTo(60);
        assertThat(respuesta.getFacilesCount()).isEqualTo(15);
        assertThat(respuesta.getMediasCount()).isEqualTo(30);
        assertThat(respuesta.getDificilesCount()).isEqualTo(15);
        assertThat(respuesta.getHashSha256()).hasSize(64);

        ArgumentCaptor<BancoPreguntas> banco = ArgumentCaptor.forClass(BancoPreguntas.class);
        verify(bancoRepository).save(banco.capture());
        assertThat(banco.getValue().getRolExamenId()).isEqualTo(rol.getId());
        assertThat(banco.getValue().getTotalReactivos()).isEqualTo(60);
        assertThat(banco.getValue().getEstado()).isEqualTo("VALIDADO");

        ArgumentCaptor<Reactivo> reactivo = ArgumentCaptor.forClass(Reactivo.class);
        verify(reactivoRepository, times(60)).save(reactivo.capture());
        List<Reactivo> reactivos = reactivo.getAllValues();
        assertThat(reactivos).extracting(Reactivo::getNumeroOrden)
                .containsExactlyElementsOf(java.util.stream.IntStream.rangeClosed(1, 60).boxed().toList());
        assertThat(reactivos).extracting(Reactivo::getBancoId).containsOnly(respuesta.getBancoPreguntasId());
        assertThat(reactivos).allSatisfy(item -> {
            assertThat(item.getEnunciado()).isNull();
            assertThat(item.getImagenBase64()).isNull();
            assertThat(item.getOpcionesJson()).isNull();
            assertThat(item.getRespuestaCorrecta()).isNull();
        });

        verify(rolExamenService).validarPorBanco(
                rol.getId(), respuesta.getHashSha256(), null);
    }

    @Test
    void cargaValidaAceptaReactivosPorEncimaDeLasCuotasMinimas() throws Exception {
        MockMultipartFile archivo = crearExcel(61);
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isTrue();
        assertThat(respuesta.getTotalReactivos()).isEqualTo(61);
        assertThat(respuesta.getFacilesCount()).isEqualTo(15);
        assertThat(respuesta.getMediasCount()).isEqualTo(30);
        assertThat(respuesta.getDificilesCount()).isEqualTo(16);
        verify(reactivoRepository, times(61)).save(any(Reactivo.class));
    }

    @Test
    void cargaRechazaUnRolDeExamenInexistente() {
        when(rolRepository.findById("ROL-INEXISTENTE")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.cargarDesdeExcel(
                "ROL-INEXISTENTE", crearExcel(60), "Docente Oficial"))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("Rol de examen no encontrado");
    }

    @Test
    void cargaInvalidaNoPersisteDatosNiCambiaElRol() throws Exception {
        MockMultipartFile archivo = crearExcel(59);
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isFalse();
        assertThat(respuesta.getErroresValidacion()).anyMatch(error -> error.contains("mínimo 60 preguntas"));
        verify(bancoRepository, never()).save(any());
        verify(reactivoRepository, never()).save(any());
        verify(rolExamenService, never()).validarPorBanco(anyString(), anyString(), anyString());
    }

    @Test
    void rechazaCargaOReemplazoCuandoElRolYaFueGeneradoAntesDeProcesarElArchivo() throws Exception {
        rol.setEstadoFlujo(EstadoFlujo.GENERADO);
        MockMultipartFile archivo = crearExcel(60);
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isFalse();
        assertThat(respuesta.getErroresValidacion())
                .anyMatch(error -> error.contains("antes de GENERADO"));
        verify(bancoRepository, never()).save(any());
        verify(bancoRepository, never()).deleteAll(any());
        verify(reactivoRepository, never()).save(any());
        verify(rolExamenService, never()).validarPorBanco(anyString(), anyString(), anyString());
    }

    @Test
    void aceptaLasEtiquetasOficialesDelExcelSinErroresDeTipo() throws Exception {
        String[] tiposOficiales = {
                "Selección de la mejor respuesta",
                "Verdadero o Falso Simple",
                "Respuesta A/B/Ambas/Ninguna",
                "Verdadero o Falso Complejas"
        };
        MockMultipartFile archivo = crearExcel(60, tiposOficiales);
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isTrue();
        assertThat(respuesta.getErroresValidacion()).isEmpty();
        verify(reactivoRepository, times(60)).save(any(Reactivo.class));
    }

    @Test
    void rechazaPremisasCuandoElEnunciadoNoTieneDosLineas() throws Exception {
        MockMultipartFile archivo = crearExcel(60, new String[]{"Respuesta A/B/Ambas/Ninguna"});
        try (XSSFWorkbook workbook = new XSSFWorkbook(archivo.getInputStream());
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            workbook.getSheet("Banco").getRow(1).getCell(2).setCellValue("Solo se registró una premisa");
            workbook.write(output);
            archivo = new MockMultipartFile(
                    "file", "premisas-sin-dos-lineas.xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    output.toByteArray());
        }
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isFalse();
        assertThat(respuesta.getErroresValidacion())
                .anyMatch(error -> error.contains("enunciado de A/B/Ambas/Ninguna")
                        && error.contains("exactamente 2 líneas"));
        verify(bancoRepository, never()).save(any());
        verify(reactivoRepository, never()).save(any());
    }

    @Test
    void aceptaLaDescripcionCompletaDeLaClaveGeneradaPorLaListaOficial() throws Exception {
        MockMultipartFile archivo = crearExcel(60, new String[]{"Verdadero o Falso Complejas"});
        try (XSSFWorkbook workbook = new XSSFWorkbook(archivo.getInputStream());
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            Row row = workbook.getSheet("Banco").getRow(1);
            row.getCell(3).setCellValue("1. La energía no se crea ni se destruye, solo se transforma.");
            row.getCell(4).setCellValue("2. Los virus informáticos son organismos vivos.");
            row.getCell(5).setCellValue("3. El sonido puede propagarse en el vacío.");
            row.getCell(6).setCellValue("4. La contraseña 123456 es altamente segura.");
            row.getCell(7).setCellValue("");
            row.getCell(8).setCellValue("B: 1 y 3 son verdaderas");
            workbook.write(output);
            archivo = new MockMultipartFile(
                    "file", "vf-complejas-clave-descriptiva.xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    output.toByteArray());
        }
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isTrue();
        assertThat(respuesta.getErroresValidacion()).isEmpty();
        verify(reactivoRepository, times(60)).save(any(Reactivo.class));
    }

    @Test
    void aceptaLaClaveEDeVerdaderoOFalsoComplejasAunqueOpcionEEsteVacia() throws Exception {
        MockMultipartFile archivo = crearExcel(60, new String[]{"Verdadero o Falso Complejas"});
        try (XSSFWorkbook workbook = new XSSFWorkbook(archivo.getInputStream());
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            Row row = workbook.getSheet("Banco").getRow(1);
            row.getCell(8).setCellValue("E");
            workbook.write(output);
            archivo = new MockMultipartFile(
                    "file", "vf-complejas-clave-e.xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    output.toByteArray());
        }
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isTrue();
        assertThat(respuesta.getErroresValidacion()).isEmpty();
        verify(reactivoRepository, times(60)).save(any(Reactivo.class));
    }

    @Test
    void aceptaVerdaderoOFalsoConOpcionesEnBlancoYRespuestaVOF() throws Exception {
        MockMultipartFile archivo = crearExcel(60, new String[]{"Verdadero o Falso Simple"});
        try (XSSFWorkbook workbook = new XSSFWorkbook(archivo.getInputStream());
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            Row row = workbook.getSheet("Banco").getRow(1);
            row.getCell(3).setCellValue(""); // Opción A en blanco
            row.getCell(4).setCellValue(""); // Opción B en blanco
            row.getCell(8).setCellValue("V"); // Respuesta correcta "V"
            workbook.write(output);
            archivo = new MockMultipartFile(
                    "file", "vf-blanco-v.xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    output.toByteArray());
        }
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        java.util.concurrent.atomic.AtomicReference<String> respuestaCorrecta = new java.util.concurrent.atomic.AtomicReference<>();
        java.util.concurrent.atomic.AtomicReference<String> opcionesJson = new java.util.concurrent.atomic.AtomicReference<>();
        when(cifradoService.cifrarJson(any(), anyString())).thenAnswer(invocation -> {
            List<Reactivo> lista = invocation.getArgument(0);
            Reactivo primero = lista.get(0);
            respuestaCorrecta.set(primero.getRespuestaCorrecta());
            opcionesJson.set(primero.getOpcionesJson());
            return BancoEncryptedPayload.builder()
                    .ciphertext("ciphertext")
                    .nonce("nonce")
                    .wrappedDataKey("vault:v1:wrapped")
                    .keyReference("sea-banco-kek")
                    .keyVersion("1")
                    .algorithm(BancoCifradoService.ALGORITHM)
                    .build();
        });

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isTrue();
        assertThat(respuesta.getErroresValidacion()).isEmpty();
        assertThat(respuestaCorrecta.get()).isEqualTo("A");
        assertThat(opcionesJson.get()).contains("Verdadero");
        assertThat(opcionesJson.get()).contains("Falso");
    }

    @Test
    void rechazaFormulaTypstConDelimitadoresAnidadosAntesDePersistir() throws Exception {
        MockMultipartFile archivo = crearExcel(60);
        try (XSSFWorkbook workbook = new XSSFWorkbook(archivo.getInputStream());
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            workbook.getSheet("Banco").getRow(1).getCell(3).setCellValue(
                    "Costo $P = 10*( $P/A$,10%,3) - 2*($P/F$,10%,3) $");
            workbook.write(output);
            archivo = new MockMultipartFile(
                    "file", "banco-formula-typst-invalida.xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    output.toByteArray());
        }
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isFalse();
        assertThat(respuesta.getErroresValidacion())
                .anyMatch(error -> error.contains("expresión matemática incompatible")
                        && error.contains("opción A"));
        verify(bancoRepository, never()).save(any());
        verify(reactivoRepository, never()).save(any());
    }

    @Test
    void aceptaUnBloqueDeEmparejamientoConUnPrincipalYDosOpciones() throws Exception {
        MockMultipartFile archivo = crearExcelConBloqueEmparejamientoValido();
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isTrue();
        assertThat(respuesta.getErroresValidacion()).isEmpty();
        assertThat(respuesta.getTotalReactivos()).isEqualTo(60);
        verify(reactivoRepository, times(61)).save(any(Reactivo.class));
    }

    @Test
    void rechazaUnaOpcionDeEmparejamientoSinSuEnunciadoPrincipal() throws Exception {
        MockMultipartFile archivo = crearExcelConBloqueEmparejamientoValido();
        try (XSSFWorkbook workbook = new XSSFWorkbook(archivo.getInputStream());
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            workbook.getSheet("Banco").getRow(1).getCell(0).setCellValue("Opción de Emparejamiento Ampliado");
            workbook.write(output);
            archivo = new MockMultipartFile(
                    "file", "banco-sin-principal.xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    output.toByteArray());
        }
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(
                rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isFalse();
        assertThat(respuesta.getErroresValidacion())
                .anyMatch(error -> error.contains("necesita primero un enunciado principal"));
        verify(bancoRepository, never()).save(any());
        verify(reactivoRepository, never()).save(any());
    }

    private MockMultipartFile crearExcel(int totalFilas) throws Exception {
        return crearExcel(totalFilas, new String[]{"SELECCION_SIMPLE"});
    }

    private MockMultipartFile crearExcel(int totalFilas, String[] tipos) throws Exception {
        try (XSSFWorkbook workbook = new XSSFWorkbook();
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("Banco");
            Row header = sheet.createRow(0);
            String[] columnas = {
                    "tipo", "grupo", "enunciado", "A", "B", "C", "D", "E",
                    "respuesta", "dificultad"
            };
            for (int columna = 0; columna < columnas.length; columna++) {
                header.createCell(columna).setCellValue(columnas[columna]);
            }

            for (int indice = 1; indice <= totalFilas; indice++) {
                Row row = sheet.createRow(indice);
                String tipo = tipos[(indice - 1) % tipos.length];
                row.createCell(0).setCellValue(tipo);
                row.createCell(1).setCellValue("Unidad " + indice);
                boolean premisas = tipo.toUpperCase().contains("RESPUESTA A/B") || tipo.toUpperCase().contains("PREMISA");
                String enunciado = premisas
                        ? "Primera premisa de la pregunta " + indice + "\nSegunda premisa de la pregunta " + indice
                        : "Pregunta oficial " + indice;
                row.createCell(2).setCellValue(enunciado);
                boolean vfSimple = tipo.toUpperCase().contains("VERDADERO O FALSO SIMPLE");
                boolean vfCompleja = tipo.toUpperCase().contains("VERDADERO O FALSO COMPLEJ");
                boolean emparejamiento = tipo.toUpperCase().contains("EMPAREJAMIENTO");
                boolean subitem = tipo.toUpperCase().contains("SUBÍTEM") || tipo.toUpperCase().contains("SUBITEM");
                boolean emparejamientoHijo = emparejamiento && !subitem;
                row.createCell(3).setCellValue(vfSimple ? "Verdadero" : emparejamientoHijo ? "" : "Respuesta A");
                row.createCell(4).setCellValue(vfSimple ? "Falso" : emparejamientoHijo ? "" : "Respuesta B");
                row.createCell(5).setCellValue(vfSimple || emparejamientoHijo ? "" : "Respuesta C");
                row.createCell(6).setCellValue(vfSimple || emparejamientoHijo ? "" : "Respuesta D");
                row.createCell(7).setCellValue(vfSimple || vfCompleja || premisas || emparejamientoHijo ? "" : "Respuesta E");
                row.createCell(8).setCellValue("A");
                row.createCell(9).setCellValue(indice <= 15 ? 1 : indice <= 45 ? 2 : 3);
            }

            workbook.write(output);
            return new MockMultipartFile(
                    "file",
                    "banco-oficial.xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    output.toByteArray());
        }
    }

    private MockMultipartFile crearExcelConBloqueEmparejamientoValido() throws Exception {
        try (XSSFWorkbook workbook = new XSSFWorkbook();
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("Banco");
            String[] columnas = {
                    "tipo", "grupo", "enunciado", "A", "B", "C", "D", "E",
                    "respuesta", "dificultad"
            };
            Row header = sheet.createRow(0);
            for (int columna = 0; columna < columnas.length; columna++) {
                header.createCell(columna).setCellValue(columnas[columna]);
            }

            crearFila(sheet, 1, "Emparejamiento Ampliado", "EMP-01",
                    "Relaciona cada enunciado con el concepto correcto", "Clave A", "Clave B", "", "", "", "", "");
            crearFila(sheet, 2, "Opción de Emparejamiento Ampliado", "EMP-01",
                    "Primera relación", "", "", "", "", "", "A", "1");
            crearFila(sheet, 3, "Opción de Emparejamiento Ampliado", "EMP-01",
                    "Segunda relación", "", "", "", "", "", "B", "1");

            // Hay 1 fila madre + 2 filas hijas + 58 preguntas independientes.
            // La fila madre no debe consumir una de las 60 preguntas oficiales.
            for (int indice = 4; indice <= 61; indice++) {
                int posicion = indice - 3;
                String dificultad = posicion <= 13 ? "1" : posicion <= 43 ? "2" : "3";
                crearFila(sheet, indice, "SELECCION_SIMPLE", "",
                        "Pregunta oficial " + indice, "Respuesta A", "Respuesta B", "Respuesta C", "Respuesta D", "Respuesta E", "A", dificultad);
            }

            workbook.write(output);
            return new MockMultipartFile(
                    "file", "bloque-emparejamiento.xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    output.toByteArray());
        }
    }

    private void crearFila(Sheet sheet, int fila, String tipo, String grupo, String enunciado,
                           String opcionA, String opcionB, String opcionC, String opcionD, String opcionE,
                           String respuesta, String dificultad) {
        Row row = sheet.createRow(fila);
        String[] valores = {tipo, grupo, enunciado, opcionA, opcionB, opcionC, opcionD, opcionE, respuesta, dificultad};
        for (int columna = 0; columna < valores.length; columna++) {
            row.createCell(columna).setCellValue(valores[columna]);
        }
    }
    @Test
    void cargaConValidacionGruposActivaFallaSiFaltanGrupos() throws Exception {
        ConfiguracionEvaluacionesDto configDto = new ConfiguracionEvaluacionesDto();
        configDto.setValidarCuotasGrupos(true);
        when(configuracionEvaluacionesService.obtener()).thenReturn(configDto);
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        // Excel con 60 preguntas de SELECCION_SIMPLE (G2=60, G1=0, G3=0)
        MockMultipartFile archivo = crearExcel(60);
        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(rol.getId(), archivo, "Docente Oficial");

        assertThat(respuesta.isExito()).isFalse();
        assertThat(respuesta.getErroresValidacion()).anyMatch(e -> e.contains("Grupo 1"));
        assertThat(respuesta.getErroresValidacion()).anyMatch(e -> e.contains("Grupo 3"));
    }

    @Test
    void cargaConValidacionGruposActivaPasaCon15G1_30G2_15G3() throws Exception {
        ConfiguracionEvaluacionesDto configDto = new ConfiguracionEvaluacionesDto();
        configDto.setValidarCuotasGrupos(true);
        when(configuracionEvaluacionesService.obtener()).thenReturn(configDto);
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        try (XSSFWorkbook workbook = new XSSFWorkbook();
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("Banco");
            String[] columnas = {"tipo", "grupo", "enunciado", "A", "B", "C", "D", "E", "respuesta", "dificultad"};
            Row header = sheet.createRow(0);
            for (int cIdx = 0; cIdx < columnas.length; cIdx++) {
                header.createCell(cIdx).setCellValue(columnas[cIdx]);
            }

            // G1: 15 preguntas de Verdadero o Falso Simple (dificultad 1)
            for (int i = 1; i <= 15; i++) {
                crearFila(sheet, i, "Verdadero o Falso Simple", "G1", "Pregunta VF " + i, "Verdadero", "Falso", "", "", "", "A", "1");
            }

            // G2: 30 preguntas de Selección de la mejor respuesta (dificultad 2)
            for (int i = 16; i <= 45; i++) {
                crearFila(sheet, i, "Selección de la mejor respuesta", "G2", "Pregunta SM " + i, "A", "B", "C", "D", "E", "A", "2");
            }

            // G3: 15 preguntas de Casos o Problemas (1 tronco + 15 subítemes dificultad 3, en grupos de 5)
            for (int caso = 1; caso <= 3; caso++) {
                int base = 46 + (caso - 1) * 6;
                crearFila(sheet, base, "Caso Clínico", "CASO-" + caso, "Descripción de caso " + caso, "", "", "", "", "", "", "");
                for (int sub = 1; sub <= 5; sub++) {
                    crearFila(sheet, base + sub, "Subítem de Caso", "CASO-" + caso, "Subpregunta " + sub, "A", "B", "C", "D", "E", "A", "3");
                }
            }

            workbook.write(output);
            MockMultipartFile archivo = new MockMultipartFile("file", "banco-balanceado.xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", output.toByteArray());

            CargaBancoResponseDto respuesta = service.cargarDesdeExcel(rol.getId(), archivo, "Docente Oficial");
            assertThat(respuesta.isExito()).isTrue();
            assertThat(respuesta.getTotalReactivos()).isEqualTo(60);
            assertThat(respuesta.getCuotasGruposAplicadas()).isTrue();
        }
    }

    @Test
    void aceptaFormulasConReferenciasExternasSanitizadas() throws Exception {
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        try (XSSFWorkbook workbook = new XSSFWorkbook();
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("Banco");
            Sheet sheetVal = workbook.createSheet("VALIDACIONES");
            Row rVal = sheetVal.createRow(0);
            rVal.createCell(6).setCellValue("1P"); // G1 = 1P

            String[] columnas = {"tipo", "grupo", "enunciado", "A", "B", "C", "D", "E", "respuesta", "dificultad", "parcial"};
            Row header = sheet.createRow(0);
            for (int cIdx = 0; cIdx < columnas.length; cIdx++) {
                header.createCell(cIdx).setCellValue(columnas[cIdx]);
            }

            for (int i = 1; i <= 60; i++) {
                String dif = i <= 15 ? "1" : (i <= 45 ? "2" : "3");
                Row r = sheet.createRow(i);
                r.createCell(0).setCellValue("Selección de la mejor respuesta");
                r.createCell(1).setCellValue("G" + i);
                r.createCell(2).setCellValue("Pregunta con formula " + i);
                if (i == 24) {
                    Cell cellD = r.createCell(3);
                    cellD.setCellFormula("[1]Banco!D23");
                } else {
                    r.createCell(3).setCellValue("Opción A " + i);
                }
                r.createCell(4).setCellValue("Opción B");
                r.createCell(5).setCellValue("Opción C");
                r.createCell(6).setCellValue("Opción D");
                r.createCell(7).setCellValue("Opción E");
                r.createCell(8).setCellValue("A");
                r.createCell(9).setCellValue(dif);

                Cell cellK = r.createCell(10);
                if (i == 49) {
                    cellK.setCellFormula("IF(TRIM($A49)=\"\",\"\",[1]VALIDACIONES!$G$1)");
                } else {
                    cellK.setCellValue("1P");
                }
            }

            workbook.write(output);
            MockMultipartFile archivo = new MockMultipartFile("file", "banco-formulas.xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", output.toByteArray());

            CargaBancoResponseDto respuesta = service.cargarDesdeExcel(rol.getId(), archivo, "Docente Oficial");
            assertThat(respuesta.isExito()).isTrue();
            assertThat(respuesta.getTotalReactivos()).isEqualTo(60);
        }
    }

    @Test
    void examenFinalRequiereCientoVeintePreguntasYRechazaSesenta() throws Exception {
        rol.setTipoParcial(TipoParcial.FINAL);
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        MockMultipartFile archivoSesenta = crearExcel(60);
        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(rol.getId(), archivoSesenta, "Docente Oficial");

        assertThat(respuesta.isExito()).isFalse();
        assertThat(respuesta.getErroresValidacion())
                .anyMatch(err -> err.contains("120 preguntas"))
                .anyMatch(err -> err.contains("30 preguntas fáciles"))
                .anyMatch(err -> err.contains("60 preguntas medias"))
                .anyMatch(err -> err.contains("30 preguntas difíciles"));
    }

    @Test
    void examenFinalAceptaCientoVeintePreguntasConCuotasTreintaSesentaTreinta() throws Exception {
        rol.setTipoParcial(TipoParcial.FINAL);
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        MockMultipartFile archivoCientoVeinte = crearExcelFinal(120);
        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(rol.getId(), archivoCientoVeinte, "Docente Oficial");

        assertThat(respuesta.isExito()).isTrue();
        assertThat(respuesta.getTotalReactivos()).isEqualTo(120);
    }

    @Test
    void segundaInstanciaRequiereCientoVeintePreguntasYRechazaSesenta() throws Exception {
        rol.setTipoParcial(TipoParcial.SEGUNDA_INSTANCIA);
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        MockMultipartFile archivoSesenta = crearExcelConCuotas(60, 15, 45, "2P");
        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(rol.getId(), archivoSesenta, "Docente Oficial");

        assertThat(respuesta.isExito()).isFalse();
        assertThat(respuesta.getErroresValidacion())
                .anyMatch(err -> err.contains("120 preguntas"))
                .anyMatch(err -> err.contains("30 preguntas fáciles"))
                .anyMatch(err -> err.contains("60 preguntas medias"))
                .anyMatch(err -> err.contains("30 preguntas difíciles"))
                .anyMatch(err -> err.contains("parcial '2P' no coincide"));
    }

    @Test
    void segundaInstanciaAceptaCientoVeintePreguntasConParcialDosIYCuotasTreintaSesentaTreinta() throws Exception {
        rol.setTipoParcial(TipoParcial.SEGUNDA_INSTANCIA);
        when(rolRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        MockMultipartFile archivoCientoVeinte = crearExcelConCuotas(120, 30, 90, "2I");
        CargaBancoResponseDto respuesta = service.cargarDesdeExcel(rol.getId(), archivoCientoVeinte, "Docente Oficial");

        assertThat(respuesta.isExito()).isTrue();
        assertThat(respuesta.getTotalReactivos()).isEqualTo(120);
    }

    private MockMultipartFile crearExcelFinal(int totalFilas) throws Exception {
        return crearExcelConCuotas(totalFilas, 30, 90, "EF");
    }

    private MockMultipartFile crearExcelConCuotas(int totalFilas, int limiteFacil, int limiteMedio, String parcialCodigo) throws Exception {
        try (XSSFWorkbook workbook = new XSSFWorkbook();
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("Banco");
            String[] columnas = {
                    "tipo", "grupo", "enunciado", "A", "B", "C", "D", "E",
                    "respuesta", "dificultad", "parcial"
            };
            Row header = sheet.createRow(0);
            for (int columna = 0; columna < columnas.length; columna++) {
                header.createCell(columna).setCellValue(columnas[columna]);
            }

            for (int indice = 1; indice <= totalFilas; indice++) {
                Row row = sheet.createRow(indice);
                row.createCell(0).setCellValue("Selección simple");
                row.createCell(1).setCellValue("Unidad " + indice);
                row.createCell(2).setCellValue("Pregunta " + parcialCodigo + " " + indice);
                row.createCell(3).setCellValue("Respuesta A");
                row.createCell(4).setCellValue("Respuesta B");
                row.createCell(5).setCellValue("Respuesta C");
                row.createCell(6).setCellValue("Respuesta D");
                row.createCell(7).setCellValue("Respuesta E");
                row.createCell(8).setCellValue("A");
                int dificultad = indice <= limiteFacil ? 1 : (indice <= limiteMedio ? 2 : 3);
                row.createCell(9).setCellValue(dificultad);
                row.createCell(10).setCellValue(parcialCodigo);
            }

            workbook.write(output);
            return new MockMultipartFile(
                    "file",
                    "banco-" + parcialCodigo.toLowerCase() + "-" + totalFilas + ".xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    output.toByteArray());
        }
    }
}
