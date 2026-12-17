package com.xpertiflow.evaluaciones.application.banco;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.xpertiflow.evaluaciones.api.dto.banco.BancoPreguntasResponseDto;
import com.xpertiflow.evaluaciones.api.dto.banco.CargaBancoResponseDto;
import com.xpertiflow.evaluaciones.api.dto.banco.OrigenFinalBancoDto;
import com.xpertiflow.evaluaciones.api.dto.banco.ReactivoResponseDto;
import com.xpertiflow.evaluaciones.domain.enums.ModalidadExamen;
import com.xpertiflow.evaluaciones.application.RolExamenService;
import com.xpertiflow.evaluaciones.application.ConfiguracionEvaluacionesService;
import com.xpertiflow.evaluaciones.api.dto.ConfiguracionEvaluacionesDto;
import com.xpertiflow.evaluaciones.api.dto.ConfiguracionParcialDto;
import com.xpertiflow.evaluaciones.application.HistorialVerificacionService;
import com.xpertiflow.evaluaciones.domain.entity.BancoPreguntas;
import com.xpertiflow.evaluaciones.domain.entity.AuditoriaVerificacion;
import com.xpertiflow.evaluaciones.domain.entity.Reactivo;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import com.xpertiflow.evaluaciones.domain.enums.TipoParcial;
import com.xpertiflow.evaluaciones.domain.repository.BancoPreguntasRepository;
import com.xpertiflow.evaluaciones.domain.repository.ReactivoRepository;
import com.xpertiflow.evaluaciones.domain.repository.RolExamenRepository;
import com.xpertiflow.evaluaciones.domain.repository.VerificacionExamenRepository;
import com.xpertiflow.evaluaciones.domain.repository.AuditoriaVerificacionRepository;
import com.xpertiflow.evaluaciones.security.BancoCifradoService;
import com.xpertiflow.evaluaciones.security.BancoEncryptedPayload;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Service
@RequiredArgsConstructor
public class BancoPreguntasService {

    private final BancoPreguntasRepository bancoRepository;
    private final ReactivoRepository reactivoRepository;
    private final RolExamenRepository rolRepository;
    private final RolExamenService rolExamenService;
    private final ObjectMapper objectMapper;
    private final BancoCifradoService cifradoService;
    private final VerificacionExamenRepository verificacionRepository;
    private final AuditoriaVerificacionRepository auditoriaVerificacionRepository;
    private final HistorialVerificacionService historialVerificacionService;
    private final ConfiguracionEvaluacionesService configuracionEvaluacionesService;

    private static final int TOTAL_REQUERIDO = 60;
    private static final int CUOTA_FACILES = 15;
    private static final int CUOTA_MEDIAS = 30;
    private static final int CUOTA_DIFICILES = 15;
    private static final int CUOTA_GRUPO_1 = 15;
    private static final int CUOTA_GRUPO_2 = 30;
    private static final int CUOTA_GRUPO_3 = 15;
    private static final Set<String> TIPOS_GRUPO_1 = Set.of(
            "VERDADERO_O_FALSO_SIMPLE",
            "VERDADERO_O_FALSO_COMPLEJAS",
            "RESPUESTA_PREMISAS_ABCD"
    );
    private static final Set<String> TIPOS_GRUPO_2 = Set.of(
            "SELECCION_MEJOR_RESPUESTA"
    );
    private static final Set<String> TIPOS_GRUPO_3 = Set.of(
            "SUBITEM_CASO",
            "OPCION_EMPAREJAMIENTO"
    );
    private static final int MIN_HIJOS_AGRUPADOS = 2;
    private static final int MAX_HIJOS_AGRUPADOS = 10;
    private static final long MAX_ARCHIVO_BYTES = 10L * 1024L * 1024L;
    private static final int MAX_IMAGEN_BASE64_CHARS = 32767;
    private static final int MAX_IMAGEN_BYTES = 512 * 1024;
    private static final Set<String> MIME_IMAGENES_PERMITIDOS = Set.of(
            "image/png", "image/jpeg", "image/webp", "image/gif");
    private static final Set<String> ERRORES_FORMULA = Set.of("#REF!", "#DIV/0!", "#VALUE!", "#NAME?", "#N/A");
    private static final Set<String> COMANDOS_FORMULA_TYPST_PERMITIDOS = Set.of(
            "times", "cdot", "rightarrow", "to", "pm", "equiv");
    private static final Pattern COMANDO_FORMULA_TYPST = Pattern.compile("\\\\([A-Za-z]+)\\b");
    private static final Pattern BARRA_FORMULA_TYPST_INVALIDA = Pattern.compile("\\\\(?![A-Za-z])");

    public BancoPreguntasResponseDto obtenerPorRolExamenId(String rolExamenId) {
        BancoPreguntas banco = bancoRepository.findTopByRolExamenIdOrderByFechaAprobacionDesc(rolExamenId)
                .orElseThrow(() -> new RuntimeException("No existe banco de preguntas para el rol de examen: " + rolExamenId));
        return toResponseDto(banco);
    }

    private BancoPreguntasResponseDto toResponseDto(BancoPreguntas banco) {
        List<Reactivo> reactivosPersistidos = reactivoRepository
                .findByBancoIdOrderByNumeroOrdenAsc(banco.getId());
        boolean tieneDetallePersistido = !reactivosPersistidos.isEmpty();
        int totalPreguntas = tieneDetallePersistido
                ? contarPreguntasContables(reactivosPersistidos)
                : banco.getTotalReactivos();
        int faciles = tieneDetallePersistido
                ? contarPorDificultad(reactivosPersistidos, 1)
                : banco.getFacilesCount();
        int medias = tieneDetallePersistido
                ? contarPorDificultad(reactivosPersistidos, 2)
                : banco.getMediasCount();
        int dificiles = tieneDetallePersistido
                ? contarPorDificultad(reactivosPersistidos, 3)
                : banco.getDificilesCount();

        int g1 = 0;
        int g2 = 0;
        int g3 = 0;
        if (tieneDetallePersistido) {
            for (Reactivo r : reactivosPersistidos) {
                if (esPreguntaContable(r)) {
                    if (TIPOS_GRUPO_1.contains(r.getTipoReactivo())) {
                        g1++;
                    } else if (TIPOS_GRUPO_2.contains(r.getTipoReactivo())) {
                        g2++;
                    } else if (TIPOS_GRUPO_3.contains(r.getTipoReactivo())) {
                        g3++;
                    }
                }
            }
        }

        return BancoPreguntasResponseDto.builder()
                .id(banco.getId())
                .rolExamenId(banco.getRolExamenId())
                .materiaCodigo(banco.getMateriaCodigo())
                .materiaNombre(banco.getMateriaNombre())
                .grupo(banco.getGrupo())
                .tipoParcial(banco.getTipoParcial())
                .totalReactivos(totalPreguntas)
                .facilesCount(faciles)
                .mediasCount(medias)
                .dificilesCount(dificiles)
                .grupo1Count(tieneDetallePersistido ? g1 : (Boolean.TRUE.equals(banco.getCuotasGruposAplicadas()) ? 15 : null))
                .grupo2Count(tieneDetallePersistido ? g2 : (Boolean.TRUE.equals(banco.getCuotasGruposAplicadas()) ? 30 : null))
                .grupo3Count(tieneDetallePersistido ? g3 : (Boolean.TRUE.equals(banco.getCuotasGruposAplicadas()) ? 15 : null))
                .nombreArchivoExcel(banco.getNombreArchivoExcel())
                .hashSha256Integridad(banco.getHashSha256Integridad())
                .estado(banco.getEstado())
                .cuotasGruposAplicadas(Boolean.TRUE.equals(banco.getCuotasGruposAplicadas()))
                .docenteAprobador(banco.getDocenteAprobador())
                .fechaAprobacion(banco.getFechaAprobacion())
                .estadoVerificacion(verificacionRepository.findByRolExamenId(banco.getRolExamenId()).map(v -> v.getEstado()).orElse(null))
                .observacionesVerificacion(verificacionRepository.findByRolExamenId(banco.getRolExamenId()).map(v -> v.getObservacionesGenerales()).orElse(null))
                .observacionesVerificacionPreguntas(verificacionRepository.findByRolExamenId(banco.getRolExamenId()).map(v -> leerObservacionesVerificacion(v.getObservacionesPreguntasJson())).orElse(Map.of()))
                .build();
    }

    private Map<String, String> leerObservacionesVerificacion(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new com.fasterxml.jackson.core.type.TypeReference<Map<String, String>>() { });
        } catch (IOException exception) {
            return Map.of();
        }
    }

    @Transactional
    public CargaBancoResponseDto cargarDesdeExcel(String rolExamenId, MultipartFile file, String docenteAprobador) {
        return cargarDesdeExcel(rolExamenId, file, docenteAprobador, null);
    }

    @Transactional
    public CargaBancoResponseDto cargarDesdeExcel(String rolExamenId, MultipartFile file,
                                                  String docenteAprobador, String usuarioAuditoria) {
        RolExamen rol = rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));
        return cargarDesdeExcelConRol(rol, file, docenteAprobador, usuarioAuditoria);
    }

    @Transactional
    public CargaBancoResponseDto cargarDesdeExcelConRol(RolExamen rol, MultipartFile file, String docenteAprobador) {
        return cargarDesdeExcelConRol(rol, file, docenteAprobador, null);
    }

    @Transactional
    public CargaBancoResponseDto cargarDesdeExcelConRol(RolExamen rol, MultipartFile file,
                                                         String docenteAprobador, String usuarioAuditoria) {
        return cargarDesdeExcelInterno(rol, file, docenteAprobador, usuarioAuditoria);
    }

    private CargaBancoResponseDto cargarDesdeExcelInterno(RolExamen rol, MultipartFile file,
                                                          String docenteAprobador, String usuarioAuditoria) {

        List<String> errores = new ArrayList<>();
        List<Reactivo> reactivos = new ArrayList<>();

        // La carga o sustitución solo es válida antes de que se generen los
        // cuadernillos. Esta comprobación debe ejecutarse antes de procesar o
        // persistir contenido para impedir cargas parciales en estados finales.
        if (rol.getEstadoFlujo() != EstadoFlujo.PROGRAMADO
                && rol.getEstadoFlujo() != EstadoFlujo.VALIDADO) {
            return respuestaFallida(rol, List.of(
                    "El banco solo se puede cargar o reemplazar antes de GENERADO; estado actual: "
                            + rol.getEstadoFlujo().getValor()));
        }

        validarArchivo(file, errores);
        if (!errores.isEmpty()) return respuestaFallida(rol, errores);

        try (Workbook workbook = new XSSFWorkbook(file.getInputStream())) {
            sanitizarFormulas(workbook);
            Sheet sheet = encontrarHojaBanco(workbook);
            if (sheet == null) {
                errores.add("No se encontró la hoja oficial 'Banco' (se ignoran otras hojas). ");
                return respuestaFallida(rol, errores);
            }

            FormulaEvaluator evaluador = workbook.getCreationHelper().createFormulaEvaluator();
            evaluador.setIgnoreMissingWorkbooks(true);
            Map<String, Integer> columnas = validarEncabezados(sheet, evaluador, errores);
            if (!errores.isEmpty()) return respuestaFallida(rol, errores);

            int faciles = 0, medias = 0, dificiles = 0;
            int g1 = 0, g2 = 0, g3 = 0;
            Set<String> huellasPreguntas = new HashSet<>();
            List<FilaEstructura> estructura = new ArrayList<>();

            for (Row row : sheet) {
                int rowNum = row.getRowNum();
                if (rowNum == 0) continue;
                if (filaVacia(row, columnas, evaluador)) {
                    // Se conserva la posición de una fila vacía para que no se
                    // pueda ocultar una separación dentro de un bloque agrupado.
                    estructura.add(new FilaEstructura(rowNum + 1, null, ""));
                    continue;
                }

                estructura.add(new FilaEstructura(
                        rowNum + 1,
                        normalizarTipo(valor(row, columnas, "tipo", evaluador)),
                        valor(row, columnas, "grupo", evaluador)));

                Reactivo r = parsearFila(row, rowNum, columnas, evaluador, rol.getTipoParcial(), errores);
                if (r != null) {
                    String huella = huellaPregunta(r);
                    if (!huellasPreguntas.add(huella)) {
                        errores.add("Fila " + (rowNum + 1) + ": pregunta duplicada (mismo tipo, grupo y enunciado)");
                        continue;
                    }
                    reactivos.add(r);
                    if (esPreguntaContable(r)) {
                        switch (r.getNivelDificultad()) {
                            case 1 -> faciles++;
                            case 2 -> medias++;
                            case 3 -> dificiles++;
                        }
                        if (TIPOS_GRUPO_1.contains(r.getTipoReactivo())) {
                            g1++;
                        } else if (TIPOS_GRUPO_2.contains(r.getTipoReactivo())) {
                            g2++;
                        } else if (TIPOS_GRUPO_3.contains(r.getTipoReactivo())) {
                            g3++;
                        }
                    }
                }
                rowNum++;
            }

            validarEstructuraAgrupada(estructura, errores);

            int totalPreguntas = contarPreguntasContables(reactivos);
            boolean cuotasGruposAplicadas = resolverValidarCuotasGrupos();
            validarCuotas(rol.getTipoParcial(), faciles, medias, dificiles, g1, g2, g3, totalPreguntas, cuotasGruposAplicadas, errores);

            if (!errores.isEmpty()) {
                return CargaBancoResponseDto.builder()
                        .exito(false)
                        .mensaje("Validacion fallida")
                        .rolExamenId(rol.getId())
                        .cuotasGruposAplicadas(cuotasGruposAplicadas)
                        .erroresValidacion(errores)
                        .build();
            }

            // La posición es la identidad estable dentro del paquete cifrado.
            // El id de PostgreSQL todavía no existe en este punto porque se
            // genera al guardar cada reactivo después de cifrar el banco.
            for (int indice = 0; indice < reactivos.size(); indice++) {
                reactivos.get(indice).setNumeroOrden(indice + 1);
            }

            // Calcular hash del contenido JSON
            String paqueteJson = objectMapper.writeValueAsString(reactivos);
            String hash = calcularSha256(paqueteJson);

            boolean esReenvioDevuelto = verificacionRepository.findByRolExamenId(rol.getId())
                    .map(v -> "DEVUELTO".equalsIgnoreCase(v.getEstado()))
                    .orElse(false);

            if (!esReenvioDevuelto && bancoRepository.existsByRolExamenIdAndHashSha256Integridad(rol.getId(), hash)) {
                return respuestaFallida(rol, List.of("El mismo banco ya fue registrado para este rol de examen (hash SHA-256 duplicado)."));
            }

            String docenteOficial = rolExamenService.resolverNombreDocenteOficial(rol);
            if (docenteOficial == null || docenteOficial.isBlank()) {
                throw new RuntimeException("No se encontró un docente oficial en los servicios institucionales para este rol de examen");
            }

            // Una carga posterior a VALIDADO reemplaza el banco vigente para
            // que no queden dos bancos activos asociados al mismo rol.
            List<BancoPreguntas> bancosAnteriores = bancoRepository.findByRolExamenIdOrderByFechaAprobacionDesc(rol.getId());
            if (!bancosAnteriores.isEmpty()) {
                verificacionRepository.findByRolExamenId(rol.getId()).ifPresent(verificacion ->
                        bancosAnteriores.stream()
                                .filter(banco -> banco.getId().equals(verificacion.getBancoPreguntasId()))
                                .findFirst()
                                .ifPresent(banco -> historialVerificacionService.archivarDevolucion(verificacion, banco)));
            }
            if (!bancosAnteriores.isEmpty()) {
                bancoRepository.deleteAll(bancosAnteriores);
            }

            // Guardar banco. El paquete contiene todo el contenido sensible y
            // se cifra antes de tocar la base de datos.
            String bancoId = "BANCO-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
            String contexto = "banco:" + bancoId + ":rol:" + rol.getId();
            BancoEncryptedPayload paqueteCifrado = cifradoService.cifrarJson(reactivos, contexto);
            BancoPreguntas banco = new BancoPreguntas();
            banco.setId(bancoId);
            banco.setRolExamenId(rol.getId());
            banco.setMateriaCodigo(rol.getMateriaCodigo());
            banco.setMateriaNombre(rol.getMateriaNombre());
            banco.setGrupo(rol.getGrupo());
            banco.setTipoParcial(rol.getTipoParcial().getValor());
            banco.setTotalReactivos(totalPreguntas);
            banco.setFacilesCount(faciles);
            banco.setMediasCount(medias);
            banco.setDificilesCount(dificiles);
            banco.setNombreArchivoExcel(file.getOriginalFilename());
            banco.setHashSha256Integridad(hash);
            banco.setPaqueteJsonEncriptado(null);
            banco.setContenidoCifrado(paqueteCifrado.getCiphertext());
            banco.setContenidoNonce(paqueteCifrado.getNonce());
            banco.setContenidoDekEnvuelta(paqueteCifrado.getWrappedDataKey());
            banco.setContenidoKekReferencia(paqueteCifrado.getKeyReference());
            banco.setContenidoKekVersion(paqueteCifrado.getKeyVersion());
            banco.setContenidoAlgoritmo(paqueteCifrado.getAlgorithm());
            banco.setEstado("VALIDADO");
            banco.setCuotasGruposAplicadas(cuotasGruposAplicadas);
            banco.setDocenteAprobador(docenteOficial.trim());
            banco.setFechaAprobacion(LocalDateTime.now());
            bancoRepository.save(banco);

            // Al sustituir el banco, cualquier aprobación previa deja de ser
            // válida. La nueva revisión se asociará al banco recién cargado.
            // Si el examen venía de una devolución u observaciones, se conserva en el historial.
            verificacionRepository.findByRolExamenId(rol.getId()).ifPresent(verificacion -> {
                if (verificacion.getBancoPreguntasId() != null) {
                    BancoPreguntas bancoAnterior = bancoRepository.findById(verificacion.getBancoPreguntasId()).orElse(null);
                    if (bancoAnterior != null) {
                        historialVerificacionService.archivarDevolucion(verificacion, bancoAnterior);
                    }
                }
                verificacion.setBancoPreguntasId(bancoId);
                verificacion.setEstado("PENDIENTE");
                verificacion.setObservacionesGenerales(null);
                verificacion.setObservacionesPreguntasJson(null);
                verificacion.setVerificadoPor(null);
                verificacion.setFechaVerificacion(null);
                verificacion.setActualizadoEn(LocalDateTime.now());
                verificacionRepository.save(verificacion);
                AuditoriaVerificacion auditoria = new AuditoriaVerificacion();
                auditoria.setRolExamenId(rol.getId());
                auditoria.setAccion("REINICIO_VERIFICACION_POR_REEMPLAZO");
                auditoria.setRealizadoPor(usuarioAuditoria == null || usuarioAuditoria.isBlank() ? "SISTEMA" : usuarioAuditoria);
                auditoria.setDetalle("El banco validado fue reemplazado; se requiere una nueva revisión");
                auditoria.setFechaEvento(LocalDateTime.now());
                auditoriaVerificacionRepository.save(auditoria);
            });

            // Guardar reactivos
            for (Reactivo r : reactivos) {
                r.setBancoId(bancoId);
                // La fuente de verdad es el paquete cifrado. No duplicar
                // preguntas ni claves en columnas legibles.
                r.setEnunciado(null);
                r.setImagenBase64(null);
                r.setOpcionesJson(null);
                r.setRespuestaCorrecta(null);
                reactivoRepository.save(r);
            }

            rolExamenService.validarPorBanco(rol.getId(), hash, usuarioAuditoria);

            return CargaBancoResponseDto.builder()
                    .exito(true)
                    .mensaje("Banco de preguntas validado y almacenado correctamente")
                    .bancoPreguntasId(bancoId)
                    .rolExamenId(rol.getId())
                    .nuevoEstado(EstadoFlujo.VALIDADO.getValor())
                    .totalReactivos(totalPreguntas)
                    .facilesCount(faciles)
                    .mediasCount(medias)
                    .dificilesCount(dificiles)
                    .grupo1Count(g1)
                    .grupo2Count(g2)
                    .grupo3Count(g3)
                    .cuotasGruposAplicadas(cuotasGruposAplicadas)
                    .hashSha256(hash)
                    .erroresValidacion(Collections.emptyList())
                    .build();

        } catch (IOException e) {
            log.warn("No se pudo leer el archivo Excel del rol {}", rol.getId(), e);
            return respuestaFallida(rol, List.of("El archivo Excel no se puede leer o tiene una estructura inválida."));
        } catch (Exception e) {
            log.error("Error al procesar y cifrar el banco de preguntas del rol {}", rol.getId(), e);
            String mensaje = (e.getMessage() != null && !e.getMessage().isBlank())
                    ? e.getMessage()
                    : "Error interno al cifrar y registrar el banco en el servidor.";
            return respuestaFallida(rol, List.of(mensaje));
        }
    }

    @Transactional(readOnly = true)
    public OrigenFinalBancoDto obtenerOrigenFinalParaSegundaInstancia(String rolExamenId) {
        RolExamen rol = rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));

        if (rol.getTipoParcial() != TipoParcial.SEGUNDA_INSTANCIA) {
            return OrigenFinalBancoDto.builder()
                    .esSegundaInstancia(false)
                    .finalEncontrado(false)
                    .finalSinCartilla(false)
                    .tieneBancoFinal(false)
                    .mensaje("No corresponde a 2da Instancia.")
                    .build();
        }

        RolExamen rolFinal = buscarRolFinalRelacionado(rol).orElse(null);
        if (rolFinal == null) {
            return OrigenFinalBancoDto.builder()
                    .esSegundaInstancia(true)
                    .finalEncontrado(false)
                    .finalSinCartilla(false)
                    .tieneBancoFinal(false)
                    .mensaje("No se encontró un Examen Final previo para este grupo/materia. Debes subir un banco Excel nuevo (mínimo 120 preguntas en banco).")
                    .build();
        }

        if (rolFinal.getModalidad() == ModalidadExamen.PRESENCIAL_SIN_CARTILLA) {
            return OrigenFinalBancoDto.builder()
                    .esSegundaInstancia(true)
                    .finalEncontrado(true)
                    .finalSinCartilla(true)
                    .tieneBancoFinal(false)
                    .finalRolExamenId(rolFinal.getId())
                    .finalGrupo(rolFinal.getGrupo())
                    .mensaje("El Examen Final se rindió Sin Cartilla: es obligatorio subir un banco de preguntas nuevo en Excel para la 2da Instancia.")
                    .build();
        }

        BancoPreguntas bancoFinal = bancoRepository.findTopByRolExamenIdOrderByFechaAprobacionDesc(rolFinal.getId()).orElse(null);
        if (bancoFinal == null) {
            return OrigenFinalBancoDto.builder()
                    .esSegundaInstancia(true)
                    .finalEncontrado(true)
                    .finalSinCartilla(false)
                    .tieneBancoFinal(false)
                    .finalRolExamenId(rolFinal.getId())
                    .finalGrupo(rolFinal.getGrupo())
                    .mensaje("El Examen Final no tiene banco de preguntas registrado. Debes subir un banco Excel nuevo.")
                    .build();
        }

        return OrigenFinalBancoDto.builder()
                .esSegundaInstancia(true)
                .finalEncontrado(true)
                .finalSinCartilla(false)
                .tieneBancoFinal(true)
                .finalRolExamenId(rolFinal.getId())
                .finalGrupo(rolFinal.getGrupo())
                .finalTotalPreguntas(bancoFinal.getTotalReactivos())
                .mensaje("Podés reutilizar el banco del Examen Final (" + bancoFinal.getTotalReactivos() + " preguntas) o subir un banco Excel nuevo.")
                .build();
    }

    @Transactional
    public CargaBancoResponseDto reutilizarBancoDesdeFinal(String rolExamenId, String usuarioAuditoria) {
        RolExamen rol2da = rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));

        if (rol2da.getTipoParcial() != TipoParcial.SEGUNDA_INSTANCIA) {
            return respuestaFallida(rol2da, List.of("Solo los exámenes de 2da Instancia pueden reutilizar el banco del Examen Final."));
        }

        RolExamen rolFinal = buscarRolFinalRelacionado(rol2da).orElse(null);
        if (rolFinal == null) {
            return respuestaFallida(rol2da, List.of("No se encontró un Examen Final previo para reutilizar su banco."));
        }
        if (rolFinal.getModalidad() == ModalidadExamen.PRESENCIAL_SIN_CARTILLA) {
            return respuestaFallida(rol2da, List.of("El Examen Final fue Sin Cartilla. Es obligatorio subir un banco nuevo para 2da Instancia."));
        }

        BancoPreguntas bancoFinal = bancoRepository.findTopByRolExamenIdOrderByFechaAprobacionDesc(rolFinal.getId()).orElse(null);
        if (bancoFinal == null) {
            return respuestaFallida(rol2da, List.of("El Examen Final no tiene un banco de preguntas cargado."));
        }

        try {
            List<Reactivo> reactivosOrigen = descifrarReactivosBanco(bancoFinal);
            if (reactivosOrigen.size() < 51) {
                return respuestaFallida(rol2da, List.of("El banco del Examen Final tiene " + reactivosOrigen.size() + " preguntas y se requieren al menos 51 para 2da Instancia."));
            }

            List<Reactivo> reactivosClonados = new ArrayList<>();
            int ord = 1;
            for (Reactivo orig : reactivosOrigen) {
                Reactivo clon = new Reactivo();
                clon.setNumeroOrden(ord++);
                clon.setTipoReactivo(orig.getTipoReactivo());
                clon.setEnunciado(orig.getEnunciado());
                clon.setImagenBase64(orig.getImagenBase64());
                clon.setOpcionesJson(orig.getOpcionesJson());
                clon.setRespuestaCorrecta(orig.getRespuestaCorrecta());
                clon.setNivelDificultad(orig.getNivelDificultad());
                clon.setDificultad(orig.getDificultad());
                clon.setGrupoContexto(orig.getGrupoContexto());
                clon.setPesoPuntos(orig.getPesoPuntos());
                reactivosClonados.add(clon);
            }

            String paqueteJson = objectMapper.writeValueAsString(reactivosClonados);
            String hash = calcularSha256(paqueteJson);
            String docenteOficial = rolExamenService.resolverNombreDocenteOficial(rol2da);
            if (docenteOficial == null || docenteOficial.isBlank()) {
                docenteOficial = bancoFinal.getDocenteAprobador();
            }

            List<BancoPreguntas> bancosAnteriores = bancoRepository.findByRolExamenIdOrderByFechaAprobacionDesc(rol2da.getId());
            if (!bancosAnteriores.isEmpty()) {
                bancoRepository.deleteAll(bancosAnteriores);
            }

            String bancoId = "BANCO-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
            String contexto = "banco:" + bancoId + ":rol:" + rol2da.getId();
            BancoEncryptedPayload paqueteCifrado = cifradoService.cifrarJson(reactivosClonados, contexto);

            BancoPreguntas banco = new BancoPreguntas();
            banco.setId(bancoId);
            banco.setRolExamenId(rol2da.getId());
            banco.setMateriaCodigo(rol2da.getMateriaCodigo());
            banco.setMateriaNombre(rol2da.getMateriaNombre());
            banco.setGrupo(rol2da.getGrupo());
            banco.setTipoParcial(rol2da.getTipoParcial().getValor());
            banco.setTotalReactivos(bancoFinal.getTotalReactivos());
            banco.setFacilesCount(bancoFinal.getFacilesCount());
            banco.setMediasCount(bancoFinal.getMediasCount());
            banco.setDificilesCount(bancoFinal.getDificilesCount());
            banco.setNombreArchivoExcel("HEREDADO_FINAL_" + (bancoFinal.getNombreArchivoExcel() != null ? bancoFinal.getNombreArchivoExcel() : rolFinal.getId()));
            banco.setHashSha256Integridad(hash);
            banco.setContenidoCifrado(paqueteCifrado.getCiphertext());
            banco.setContenidoNonce(paqueteCifrado.getNonce());
            banco.setContenidoDekEnvuelta(paqueteCifrado.getWrappedDataKey());
            banco.setContenidoKekReferencia(paqueteCifrado.getKeyReference());
            banco.setContenidoKekVersion(paqueteCifrado.getKeyVersion());
            banco.setContenidoAlgoritmo(paqueteCifrado.getAlgorithm());
            banco.setEstado("VALIDADO");
            banco.setCuotasGruposAplicadas(bancoFinal.getCuotasGruposAplicadas());
            banco.setDocenteAprobador(docenteOficial);
            banco.setFechaAprobacion(LocalDateTime.now());
            bancoRepository.save(banco);

            for (Reactivo r : reactivosClonados) {
                r.setBancoId(bancoId);
                r.setEnunciado(null);
                r.setImagenBase64(null);
                r.setOpcionesJson(null);
                r.setRespuestaCorrecta(null);
                reactivoRepository.save(r);
            }

            rolExamenService.validarPorBanco(rol2da.getId(), hash, usuarioAuditoria);

            verificacionRepository.findByRolExamenId(rolFinal.getId()).ifPresent(verifFinal -> {
                if ("VERIFICADO".equalsIgnoreCase(verifFinal.getEstado())) {
                    LocalDateTime ahora = LocalDateTime.now();
                    com.xpertiflow.evaluaciones.domain.entity.VerificacionExamen verif2da =
                            verificacionRepository.findByRolExamenId(rol2da.getId())
                                    .orElseGet(com.xpertiflow.evaluaciones.domain.entity.VerificacionExamen::new);
                    if (verif2da.getCreadoEn() == null) {
                        verif2da.setCreadoEn(ahora);
                    }
                    verif2da.setRolExamenId(rol2da.getId());
                    verif2da.setBancoPreguntasId(bancoId);
                    verif2da.setEstado("VERIFICADO");
                    verif2da.setVerificadoPor(verifFinal.getVerificadoPor() != null ? verifFinal.getVerificadoPor() : usuarioAuditoria);
                    verif2da.setFechaVerificacion(verifFinal.getFechaVerificacion() != null ? verifFinal.getFechaVerificacion() : ahora);
                    verif2da.setObservacionesGenerales("Verificación heredada automáticamente del Examen Final (" + rolFinal.getId() + ").");
                    verif2da.setActualizadoEn(ahora);
                    verificacionRepository.save(verif2da);
                }
            });

            return CargaBancoResponseDto.builder()
                    .exito(true)
                    .mensaje("Banco del Examen Final heredado y validado para 2da Instancia (" + bancoFinal.getTotalReactivos() + " preguntas).")
                    .bancoPreguntasId(bancoId)
                    .rolExamenId(rol2da.getId())
                    .nuevoEstado(EstadoFlujo.VALIDADO.getValor())
                    .totalReactivos(bancoFinal.getTotalReactivos())
                    .facilesCount(bancoFinal.getFacilesCount())
                    .mediasCount(bancoFinal.getMediasCount())
                    .dificilesCount(bancoFinal.getDificilesCount())
                    .cuotasGruposAplicadas(bancoFinal.getCuotasGruposAplicadas())
                    .hashSha256(hash)
                    .erroresValidacion(Collections.emptyList())
                    .build();
        } catch (Exception e) {
            log.error("Error al reutilizar banco del Examen Final para 2da Instancia {}", rolExamenId, e);
            return respuestaFallida(rol2da, List.of("No se pudo heredar el banco del Examen Final: " + e.getMessage()));
        }
    }

    private Optional<RolExamen> buscarRolFinalRelacionado(RolExamen rol2da) {
        List<RolExamen> finales = rolRepository.findBySedeCodigoAndMateriaCodigoAndTipoParcialAndEstadoFlujoNot(
                rol2da.getSedeCodigo(), rol2da.getMateriaCodigo(), TipoParcial.FINAL, EstadoFlujo.SUSPENDIDO);
        return finales.stream()
                .filter(f -> rol2da.getCarreraCodigo() == null || rol2da.getCarreraCodigo().equalsIgnoreCase(f.getCarreraCodigo()))
                .sorted((a, b) -> {
                    boolean aMismoGrupo = rol2da.getGrupo() != null && rol2da.getGrupo().equalsIgnoreCase(a.getGrupo());
                    boolean bMismoGrupo = rol2da.getGrupo() != null && rol2da.getGrupo().equalsIgnoreCase(b.getGrupo());
                    if (aMismoGrupo != bMismoGrupo) return aMismoGrupo ? -1 : 1;
                    return b.getFecha().compareTo(a.getFecha());
                })
                .findFirst();
    }

    private List<Reactivo> descifrarReactivosBanco(BancoPreguntas banco) throws IOException {
        BancoEncryptedPayload payload = BancoEncryptedPayload.builder()
                .ciphertext(banco.getContenidoCifrado())
                .nonce(banco.getContenidoNonce())
                .wrappedDataKey(banco.getContenidoDekEnvuelta())
                .keyReference(banco.getContenidoKekReferencia())
                .keyVersion(banco.getContenidoKekVersion())
                .algorithm(banco.getContenidoAlgoritmo())
                .build();
        String contexto = "banco:" + banco.getId() + ":rol:" + banco.getRolExamenId();
        String json = cifradoService.descifrarTexto(payload, contexto);
        return objectMapper.readValue(json, new TypeReference<List<Reactivo>>() {});
    }

    @Transactional
    public void eliminarPorRolExamenId(String rolExamenId, String confirmacion, String usuario) {
        if (!"ELIMINAR".equals(confirmacion == null ? "" : confirmacion.trim().toUpperCase(Locale.ROOT))) {
            throw new IllegalArgumentException("Debe escribir ELIMINAR para confirmar la eliminación del banco.");
        }

        RolExamen rol = rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));
        if (rol.getEstadoFlujo() != EstadoFlujo.PROGRAMADO && rol.getEstadoFlujo() != EstadoFlujo.VALIDADO) {
            throw new IllegalStateException("El banco solo se puede eliminar cuando el rol de examen está PROGRAMADO o VALIDADO; estado actual: "
                    + rol.getEstadoFlujo().getValor());
        }

        List<BancoPreguntas> bancos = bancoRepository.findByRolExamenIdOrderByFechaAprobacionDesc(rolExamenId);
        if (bancos.isEmpty()) {
            throw new RuntimeException("El examen no tiene un banco de preguntas cargado.");
        }

        // La FK de reactivos tiene ON DELETE CASCADE; se eliminan todos los
        // registros históricos del rol para que el indicador quede coherente.
        bancoRepository.deleteAll(bancos);
        rolExamenService.revertirPorEliminacionBanco(rolExamenId, usuario);
    }

    private Reactivo parsearFila(Row row, int rowNum, Map<String, Integer> columnas,
                                 FormulaEvaluator evaluador, TipoParcial parcialEsperado,
                                 List<String> errores) {
        int erroresIniciales = errores.size();
        String tipo = valor(row, columnas, "tipo", evaluador);
        String grupo = valor(row, columnas, "grupo", evaluador);
        String enunciado = valor(row, columnas, "enunciado", evaluador);
        String imagenBase64 = normalizarImagenBase64(valor(row, columnas, "imagen_base64", evaluador), rowNum, errores);
        String respuestaOriginal = valor(row, columnas, "respuesta_correcta", evaluador);
        String dificultadStr = valor(row, columnas, "dificultad", evaluador);
        String parcial = valor(row, columnas, "parcial", evaluador);
        String pesoStr = valor(row, columnas, "peso", evaluador);

        if (tipo.isBlank()) {
            errores.add("Fila " + (rowNum + 1) + ": tipo de pregunta obligatorio");
            return null;
        }

        String tipoNormalizado = normalizarTipo(tipo);
        if (tipoNormalizado == null) {
            errores.add("Fila " + (rowNum + 1) + ": tipo desconocido '" + tipo + "'");
            return null;
        }

        boolean filaMadreCaso = "CASO_CLINICO_TRONCO".equals(tipoNormalizado);
        boolean filaMadreEmparejamiento = "EMPAREJAMIENTO_TRONCO".equals(tipoNormalizado);
        boolean sinRespuestaDirecta = filaMadreCaso || filaMadreEmparejamiento;

        if (enunciado.isBlank() && filaMadreEmparejamiento) {
            enunciado = "De la lista de opciones, seleccione la respuesta correcta para cada enunciado";
        }
        if (enunciado.isBlank()) {
            errores.add("Fila " + (rowNum + 1) + ": enunciado vacío");
        }
        validarTexto("enunciado", enunciado, rowNum, 10000, errores);
        if ("RESPUESTA_PREMISAS_ABCD".equals(tipoNormalizado) && !enunciadoPremisasValido(enunciado)) {
            errores.add("Fila " + (rowNum + 1) + ": enunciado de A/B/Ambas/Ninguna debe contener exactamente 2 líneas no vacías: una para cada premisa");
        }

        if (grupo.length() > 100) {
            errores.add("Fila " + (rowNum + 1) + ": grupo supera los 100 caracteres");
        }
        if (Set.of("CASO_CLINICO_TRONCO", "SUBITEM_CASO", "EMPAREJAMIENTO_TRONCO", "OPCION_EMPAREJAMIENTO").contains(tipoNormalizado)
                && grupo.isBlank()) {
            errores.add("Fila " + (rowNum + 1) + ": esta pregunta necesita un código de grupo para relacionarla con su enunciado principal");
        }

        if (!parcial.isBlank() && !parcialCoincide(parcial, parcialEsperado)) {
            errores.add("Fila " + (rowNum + 1) + ": parcial '" + parcial + "' no coincide con el parcial del rol de examen");
        }

        int nivelDificultad = 2;
        boolean noLlevaDificultad = filaMadreCaso || filaMadreEmparejamiento;
        if (noLlevaDificultad) {
            if (!dificultadStr.isBlank()) {
                errores.add("Fila " + (rowNum + 1) + ": esta tipología no debe llevar dificultad");
            }
        } else {
            nivelDificultad = parsearDificultad(dificultadStr);
            if (nivelDificultad == 0) {
                errores.add("Fila " + (rowNum + 1) + ": dificultad inválida '" + dificultadStr + "' (use 1, 2 o 3)");
            }
        }

        BigDecimal peso = BigDecimal.ONE;
        if (!pesoStr.isBlank()) {
            try {
                peso = new BigDecimal(pesoStr.replace(',', '.'));
                if (peso.signum() <= 0 || peso.compareTo(new BigDecimal("100")) > 0 || peso.scale() > 2) {
                    throw new IllegalArgumentException();
                }
            } catch (Exception exception) {
                errores.add("Fila " + (rowNum + 1) + ": peso inválido '" + pesoStr + "' (mayor que 0, máximo 100 y 2 decimales)");
                peso = BigDecimal.ONE;
            }
        }

        String[] letras = {"A", "B", "C", "D", "E"};
        Map<String, String> textosOpciones = new LinkedHashMap<>();
        for (String letra : letras) {
            String texto = valor(row, columnas, "opcion_" + letra.toLowerCase(Locale.ROOT), evaluador);
            textosOpciones.put(letra, texto);
        }
        if ("VERDADERO_O_FALSO_SIMPLE".equals(tipoNormalizado)) {
            if (textosOpciones.get("A").isBlank()) textosOpciones.put("A", "Verdadero");
            if (textosOpciones.get("B").isBlank()) textosOpciones.put("B", "Falso");
        } else if ("RESPUESTA_PREMISAS_ABCD".equals(tipoNormalizado)) {
            if (textosOpciones.get("A").isBlank()) textosOpciones.put("A", "A. Si la primera es verdadera");
            if (textosOpciones.get("B").isBlank()) textosOpciones.put("B", "B. Si la segunda es verdadera");
            if (textosOpciones.get("C").isBlank()) textosOpciones.put("C", "C. Si ambas son verdaderas");
            if (textosOpciones.get("D").isBlank()) textosOpciones.put("D", "D. Si ninguna es verdadera");
        }
        for (String letra : letras) {
            validarTexto("opción " + letra, textosOpciones.get(letra), rowNum, 2000, errores);
        }
        validarOpciones(tipoNormalizado, textosOpciones, rowNum, errores);

        String respuesta = normalizarRespuestaCorrecta(respuestaOriginal, tipoNormalizado);
        if (sinRespuestaDirecta) {
            if (!respuestaOriginal.isBlank()) {
                errores.add("Fila " + (rowNum + 1) + ": esta tipología no debe llevar respuesta correcta directa");
            }
            respuesta = "A";
        } else if (respuesta.isBlank()) {
            errores.add("Fila " + (rowNum + 1) + ": respuesta correcta debe ser un único inciso A-E");
        }
        boolean respuestaDescriptivaVfCompleja = "VERDADERO_O_FALSO_COMPLEJAS".equals(tipoNormalizado)
                && respuestaOriginal.trim().matches("(?i)[A-E]\\s*[:.)-]\\s*.+");
        if (!sinRespuestaDirecta && !respuestaOriginal.isBlank()
                && !respuestaOriginal.trim().matches("(?i)[A-E]|VERDADERO|FALSO|V|F")
                && !respuestaDescriptivaVfCompleja) {
            errores.add("Fila " + (rowNum + 1) + ": respuesta correcta inválida; debe ser un único inciso A-E");
        }
        boolean respuestaDebeApuntarAOpcion = !sinRespuestaDirecta
                && !"OPCION_EMPAREJAMIENTO".equals(tipoNormalizado)
                && !"VERDADERO_O_FALSO_COMPLEJAS".equals(tipoNormalizado);
        if (respuestaDebeApuntarAOpcion && !respuesta.isBlank()
                && !textosOpciones.getOrDefault(respuesta, "").isBlank()) {
            // La respuesta apunta a una opción activa.
        } else if (respuestaDebeApuntarAOpcion && !respuesta.isBlank()) {
            errores.add("Fila " + (rowNum + 1) + ": la respuesta correcta " + respuesta + " no tiene una opción activa");
        }

        List<Map<String, Object>> opciones = new ArrayList<>();
        for (String letra : letras) {
            String texto = textosOpciones.get(letra);
            if (!texto.isBlank()) {
                Map<String, Object> op = new LinkedHashMap<>();
                op.put("letra", letra);
                op.put("texto", texto);
                op.put("correcta", letra.equals(respuesta));
                opciones.add(op);
            }
        }

        if (errores.size() == erroresIniciales) {
            Reactivo r = new Reactivo();
            r.setTipoReactivo(tipoNormalizado);
            r.setEnunciado(enunciado);
            r.setImagenBase64(imagenBase64);
            r.setOpcionesJson(toJson(opciones));
            r.setRespuestaCorrecta(respuesta);
            r.setNivelDificultad(nivelDificultad);
            r.setDificultad(nivelDificultad == 1 ? "Fácil" : nivelDificultad == 2 ? "Medio" : "Difícil");
            r.setPesoPuntos(peso);
            r.setGrupoContexto(grupo.isBlank() ? null : grupo);
            return r;
        }
        return null;
    }

    private void validarArchivo(MultipartFile file, List<String> errores) {
        if (file == null || file.isEmpty()) {
            errores.add("Debe seleccionar un archivo Excel .xlsx no vacío.");
            return;
        }
        String nombre = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().trim().toLowerCase(Locale.ROOT);
        if (!nombre.endsWith(".xlsx")) {
            errores.add("El archivo debe tener extensión .xlsx; no se aceptan .xls, .xlsm, .csv ni archivos renombrados.");
        }
        if (file.getSize() > MAX_ARCHIVO_BYTES) {
            errores.add("El archivo supera el límite máximo de 10 MB.");
        }
    }

    private CargaBancoResponseDto respuestaFallida(RolExamen rol, List<String> errores) {
        return CargaBancoResponseDto.builder()
                .exito(false)
                .mensaje("Validación fallida")
                .rolExamenId(rol == null ? null : rol.getId())
                .erroresValidacion(errores)
                .build();
    }

    private Sheet encontrarHojaBanco(Workbook workbook) {
        for (int indice = 0; indice < workbook.getNumberOfSheets(); indice++) {
            Sheet sheet = workbook.getSheetAt(indice);
            if ("banco".equals(normalizarEncabezado(sheet.getSheetName()))) return sheet;
        }
        return null;
    }

    private Map<String, Integer> validarEncabezados(Sheet sheet, FormulaEvaluator evaluador, List<String> errores) {
        Map<String, Integer> columnas = new LinkedHashMap<>();
        Row encabezado = sheet.getRow(0);
        if (encabezado == null) {
            errores.add("La hoja Banco no tiene fila de encabezados.");
            return columnas;
        }
        for (int indice = 0; indice < encabezado.getLastCellNum(); indice++) {
            String nombre = getCellString(encabezado.getCell(indice), evaluador);
            String canonico = aliasColumna(nombre);
            if (canonico == null) continue;
            if (columnas.containsKey(canonico)) {
                errores.add("Encabezado duplicado: " + nombre);
            } else {
                columnas.put(canonico, indice);
            }
        }
        List<String> requeridas = List.of("tipo", "enunciado", "opcion_a", "opcion_b", "opcion_c", "opcion_d", "opcion_e", "respuesta_correcta", "dificultad");
        for (String requerida : requeridas) {
            if (!columnas.containsKey(requerida)) {
                errores.add("Falta la columna oficial obligatoria: " + requerida);
            }
        }
        return columnas;
    }

    private boolean filaVacia(Row row, Map<String, Integer> columnas, FormulaEvaluator evaluador) {
        List<String> campos = List.of("tipo", "grupo", "enunciado", "imagen_base64", "opcion_a", "opcion_b", "opcion_c", "opcion_d", "opcion_e", "respuesta_correcta", "dificultad", "parcial", "peso");
        return campos.stream().allMatch(campo -> valor(row, columnas, campo, evaluador).isBlank());
    }

    private String valor(Row row, Map<String, Integer> columnas, String columna, FormulaEvaluator evaluador) {
        Integer indice = columnas.get(columna);
        return indice == null ? "" : Optional.ofNullable(getCellString(row.getCell(indice), evaluador)).orElse("").trim();
    }

    private String aliasColumna(String nombre) {
        String canonico = normalizarEncabezado(nombre);
        return switch (canonico) {
            case "tipo", "tipo_reactivo", "tipo_de_reactivo" -> "tipo";
            case "grupo", "grupo_contexto" -> "grupo";
            case "enunciado", "pregunta" -> "enunciado";
            case "imagen", "imagen_base64", "imagen_base_64", "imagen_data_uri", "imagen_data" -> "imagen_base64";
            case "opcion_a", "opciona", "a" -> "opcion_a";
            case "opcion_b", "opcionb", "b" -> "opcion_b";
            case "opcion_c", "opcionc", "c" -> "opcion_c";
            case "opcion_d", "opciond", "d" -> "opcion_d";
            case "opcion_e", "opcione", "e" -> "opcion_e";
            case "respuesta", "respuesta_correcta", "clave", "clave_respuesta" -> "respuesta_correcta";
            case "dificultad", "nivel", "nivel_dificultad" -> "dificultad";
            case "parcial", "tipo_parcial" -> "parcial";
            case "peso", "peso_puntos", "puntaje" -> "peso";
            default -> null;
        };
    }

    private String normalizarEncabezado(String valor) {
        return Normalizer.normalize(valor == null ? "" : valor, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .trim()
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "_")
                .replaceAll("^_|_$", "");
    }

    private void validarTexto(String campo, String valor, int rowNum, int maximo, List<String> errores) {
        if (valor == null || valor.isBlank()) return;
        if (valor.length() > maximo) {
            errores.add("Fila " + (rowNum + 1) + ": " + campo + " supera el máximo de " + maximo + " caracteres");
        }
        if (valor.chars().anyMatch(caracter -> Character.isISOControl(caracter) && caracter != '\n' && caracter != '\r' && caracter != '\t')) {
            errores.add("Fila " + (rowNum + 1) + ": " + campo + " contiene caracteres de control no permitidos");
        }
        validarSintaxisTipst(campo, valor, rowNum, errores);
        for (String errorFormula : ERRORES_FORMULA) {
            if (valor.toUpperCase(Locale.ROOT).contains(errorFormula)) {
                errores.add("Fila " + (rowNum + 1) + ": " + campo + " contiene el error de fórmula " + errorFormula);
            }
        }
    }

    private boolean enunciadoPremisasValido(String enunciado) {
        String normalizado = enunciado.replace("\r\n", "\n").replace('\r', '\n');
        String[] lineas = normalizado.split("\\n", -1);
        return lineas.length == 2 && Arrays.stream(lineas).allMatch(linea -> !linea.isBlank());
    }

    /**
     * La previsualización divide el texto en bloques $...$ y envía cada bloque
     * al motor Typst. Una expresión con delimitadores anidados puede pasar la
     * validación estructural del Excel, pero producir bloques matemáticos con
     * paréntesis incompletos durante la generación del PDF.
     */
    private void validarSintaxisTipst(String campo, String valor, int rowNum, List<String> errores) {
        long cantidadDolares = valor.chars().filter(caracter -> caracter == '$').count();
        if (cantidadDolares % 2 != 0) {
            errores.add("Fila " + (rowNum + 1) + ": " + campo + " contiene delimitadores de fórmula $ sin cerrar");
            return;
        }

        int cursor = 0;
        while (cursor < valor.length()) {
            int apertura = valor.indexOf('$', cursor);
            if (apertura < 0) break;
            int cierre = valor.indexOf('$', apertura + 1);
            if (cierre < 0) break;

            String bloque = valor.substring(apertura + 1, cierre);
            if (!agrupadoresBalanceados(bloque)) {
                errores.add("Fila " + (rowNum + 1) + ": " + campo
                        + " contiene una expresión matemática incompatible con la previsualización Typst;"
                        + " no anides signos $ y verifica paréntesis, corchetes y llaves");
                return;
            }
            Matcher comando = COMANDO_FORMULA_TYPST.matcher(bloque);
            while (comando.find()) {
                String nombre = comando.group(1).toLowerCase(Locale.ROOT);
                if (!COMANDOS_FORMULA_TYPST_PERMITIDOS.contains(nombre)) {
                    errores.add("Fila " + (rowNum + 1) + ": " + campo
                            + " contiene el comando de fórmula \\" + comando.group(1)
                            + " no compatible con la previsualización Typst");
                    return;
                }
            }
            if (BARRA_FORMULA_TYPST_INVALIDA.matcher(bloque).find()) {
                errores.add("Fila " + (rowNum + 1) + ": " + campo
                        + " contiene una barra invertida sin un comando de fórmula válido para Typst");
                return;
            }
            cursor = cierre + 1;
        }
    }

    private boolean agrupadoresBalanceados(String valor) {
        Deque<Character> abiertos = new ArrayDeque<>();
        for (char caracter : valor.toCharArray()) {
            if (caracter == '(' || caracter == '[' || caracter == '{') {
                abiertos.push(caracter);
                continue;
            }
            if (caracter != ')' && caracter != ']' && caracter != '}') continue;
            if (abiertos.isEmpty()) return false;
            char apertura = abiertos.pop();
            if ((caracter == ')' && apertura != '(')
                    || (caracter == ']' && apertura != '[')
                    || (caracter == '}' && apertura != '{')) {
                return false;
            }
        }
        return abiertos.isEmpty();
    }

    private String normalizarImagenBase64(String valor, int rowNum, List<String> errores) {
        if (valor == null || valor.isBlank()) return null;

        String entrada = valor.trim();
        if (entrada.length() > MAX_IMAGEN_BASE64_CHARS) {
            errores.add("Fila " + (rowNum + 1) + ": imagen_base64 supera el máximo permitido de "
                    + MAX_IMAGEN_BASE64_CHARS + " caracteres (límite de una celda Excel)");
            return null;
        }

        String sufijoTamano = "";
        int indiceFragmento = entrada.indexOf('#');
        if (indiceFragmento >= 0) {
            String fragmento = entrada.substring(indiceFragmento);
            if (!fragmento.matches("(?i)#sea-size=(GRANDE|MEDIANA|PEQUENA|MUY_PEQUENA)")) {
                errores.add("Fila " + (rowNum + 1) + ": el metadato de tamaño de la imagen no es válido");
                return null;
            }
            sufijoTamano = "#sea-size=" + fragmento.substring("#sea-size=".length()).toUpperCase(Locale.ROOT);
            entrada = entrada.substring(0, indiceFragmento);
        }

        String mime = "image/png";
        String payload = entrada;
        if (entrada.regionMatches(true, 0, "data:", 0, 5)) {
            int separador = entrada.indexOf(',');
            if (separador < 0) {
                errores.add("Fila " + (rowNum + 1) + ": imagen_base64 debe usar el formato data:image/...;base64,...");
                return null;
            }
            String metadata = entrada.substring(5, separador).toLowerCase(Locale.ROOT);
            int puntoYComa = metadata.indexOf(';');
            mime = puntoYComa > 0 ? metadata.substring(0, puntoYComa) : metadata;
            if (!metadata.contains(";base64") || !MIME_IMAGENES_PERMITIDOS.contains(mime)) {
                errores.add("Fila " + (rowNum + 1) + ": formato de imagen no permitido; use PNG, JPEG, WEBP o GIF en Base64");
                return null;
            }
            payload = entrada.substring(separador + 1);
        }

        payload = payload.replaceAll("\\s+", "");
        try {
            byte[] bytes = Base64.getDecoder().decode(payload);
            if (bytes.length == 0 || bytes.length > MAX_IMAGEN_BYTES) {
                errores.add("Fila " + (rowNum + 1) + ": la imagen debe pesar entre 1 byte y 512 KB");
                return null;
            }
            return "data:" + mime + ";base64," + payload + sufijoTamano;
        } catch (IllegalArgumentException ex) {
            errores.add("Fila " + (rowNum + 1) + ": imagen_base64 no contiene una codificación Base64 válida");
            return null;
        }
    }

    private void validarOpciones(String tipo, Map<String, String> opciones, int rowNum, List<String> errores) {
        Set<String> textos = new HashSet<>();
        for (Map.Entry<String, String> entrada : opciones.entrySet()) {
            if (entrada.getValue().isBlank()) continue;
            String huella = normalizarContenido(entrada.getValue());
            if (!textos.add(huella)) {
                errores.add("Fila " + (rowNum + 1) + ": las opciones contienen texto duplicado");
            }
        }

        List<String> completas = List.of("A", "B", "C", "D", "E");
        List<String> abcd = List.of("A", "B", "C", "D");
        switch (tipo) {
            case "SELECCION_MEJOR_RESPUESTA", "SUBITEM_CASO" -> exigirOpciones(opciones, completas, rowNum, errores);
            case "VERDADERO_O_FALSO_SIMPLE" -> {
                exigirOpciones(opciones, List.of("A", "B"), rowNum, errores);
                exigirVacias(opciones, List.of("C", "D", "E"), rowNum, errores);
            }
            case "VERDADERO_O_FALSO_COMPLEJAS", "RESPUESTA_PREMISAS_ABCD" -> {
                exigirOpciones(opciones, abcd, rowNum, errores);
                exigirVacias(opciones, List.of("E"), rowNum, errores);
            }
            case "CASO_CLINICO_TRONCO" -> exigirVacias(opciones, completas, rowNum, errores);
            case "EMPAREJAMIENTO_TRONCO" -> {
                int activas = (int) opciones.values().stream().filter(valor -> !valor.isBlank()).count();
                if (activas < 2 || activas > 5) errores.add("Fila " + (rowNum + 1) + ": el enunciado principal debe tener entre 2 y 5 opciones de referencia en las columnas A a E");
            }
            case "OPCION_EMPAREJAMIENTO" -> exigirVacias(opciones, completas, rowNum, errores);
            default -> { }
        }
    }

    private void exigirOpciones(Map<String, String> opciones, List<String> requeridas, int rowNum, List<String> errores) {
        for (String letra : requeridas) {
            if (opciones.getOrDefault(letra, "").isBlank()) {
                errores.add("Fila " + (rowNum + 1) + ": falta el texto de la opción " + letra);
            }
        }
    }

    private void exigirVacias(Map<String, String> opciones, List<String> letras, int rowNum, List<String> errores) {
        for (String letra : letras) {
            if (!opciones.getOrDefault(letra, "").isBlank()) {
                errores.add("Fila " + (rowNum + 1) + ": la opción " + letra + " no aplica para esta tipología");
            }
        }
    }

    private void validarEstructuraAgrupada(List<FilaEstructura> filas, List<String> errores) {
        validarBloqueAgrupado(
                filas,
                "EMPAREJAMIENTO_TRONCO",
                "OPCION_EMPAREJAMIENTO",
                "emparejamiento",
                "opciones de emparejamiento",
                errores);
        validarBloqueAgrupado(
                filas,
                "CASO_CLINICO_TRONCO",
                "SUBITEM_CASO",
                "caso o problema",
                "preguntas relacionadas",
                errores);
    }

    private void validarBloqueAgrupado(
            List<FilaEstructura> filas,
            String tipoPrincipal,
            String tipoHijo,
            String nombreBloque,
            String nombreHijos,
            List<String> errores) {
        Map<String, List<FilaEstructura>> principalesPorGrupo = agruparPorGrupo(filas, tipoPrincipal);
        Map<String, List<FilaEstructura>> hijosPorGrupo = agruparPorGrupo(filas, tipoHijo);
        Set<String> grupos = new LinkedHashSet<>();
        grupos.addAll(principalesPorGrupo.keySet());
        grupos.addAll(hijosPorGrupo.keySet());

        for (String grupo : grupos) {
            List<FilaEstructura> principales = principalesPorGrupo.getOrDefault(grupo, List.of());
            List<FilaEstructura> hijos = hijosPorGrupo.getOrDefault(grupo, List.of());

            if (principales.isEmpty()) {
                for (FilaEstructura hijo : hijos) {
                    errores.add("Fila " + hijo.fila() + ": esta " + nombreBloque
                            + " necesita primero un enunciado principal con el mismo grupo '" + grupo + "'");
                }
                continue;
            }

            if (principales.size() > 1) {
                for (int indice = 1; indice < principales.size(); indice++) {
                    errores.add("Fila " + principales.get(indice).fila() + ": el grupo '" + grupo
                            + "' solo puede tener un enunciado principal de " + nombreBloque);
                }
            }

            FilaEstructura principal = principales.get(0);
            if (hijos.size() < MIN_HIJOS_AGRUPADOS || hijos.size() > MAX_HIJOS_AGRUPADOS) {
                errores.add("Fila " + principal.fila() + ": el grupo '" + grupo + "' necesita entre "
                        + MIN_HIJOS_AGRUPADOS + " y " + MAX_HIJOS_AGRUPADOS + " " + nombreHijos);
            }

            int posicionPrincipal = filas.indexOf(principal);
            Set<Integer> posicionesInmediatas = new HashSet<>();
            for (int posicion = posicionPrincipal + 1; posicion < filas.size(); posicion++) {
                FilaEstructura siguiente = filas.get(posicion);
                if (tipoHijo.equals(siguiente.tipo()) && grupo.equals(siguiente.grupo())) {
                    posicionesInmediatas.add(posicion);
                    continue;
                }
                break;
            }

            for (FilaEstructura hijo : hijos) {
                int posicionHijo = filas.indexOf(hijo);
                if (!posicionesInmediatas.contains(posicionHijo)) {
                    errores.add("Fila " + hijo.fila() + ": esta fila debe aparecer inmediatamente después del enunciado principal del grupo '"
                            + grupo + "'; no dejes otras filas entre ambos");
                }
            }
        }
    }

    private Map<String, List<FilaEstructura>> agruparPorGrupo(List<FilaEstructura> filas, String tipo) {
        Map<String, List<FilaEstructura>> resultado = new LinkedHashMap<>();
        for (FilaEstructura fila : filas) {
            if (tipo.equals(fila.tipo()) && !fila.grupo().isBlank()) {
                resultado.computeIfAbsent(fila.grupo(), ignorado -> new ArrayList<>()).add(fila);
            }
        }
        return resultado;
    }

    private String normalizarRespuestaCorrecta(String respuesta, String tipo) {
        String valor = respuesta == null ? "" : respuesta.trim().toUpperCase(Locale.ROOT);
        if ("VERDADERO_O_FALSO_SIMPLE".equals(tipo)) {
            if ("VERDADERO".equals(valor) || "V".equals(valor)) return "A";
            if ("FALSO".equals(valor) || "F".equals(valor)) return "B";
        }
        if ("VERDADERO_O_FALSO_COMPLEJAS".equals(tipo)
                && valor.matches("[A-E]\\s*[:.)-]\\s*.+")) {
            return valor.substring(0, 1);
        }
        return valor.matches("[A-E]") ? valor : "";
    }

    private int parsearDificultad(String dificultad) {
        String valor = Normalizer.normalize(dificultad == null ? "" : dificultad, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").trim().toUpperCase(Locale.ROOT);
        return switch (valor) {
            case "1", "FACIL" -> 1;
            case "2", "MEDIO" -> 2;
            case "3", "DIFICIL" -> 3;
            default -> 0;
        };
    }

    private boolean parcialCoincide(String parcial, TipoParcial esperado) {
        if (esperado == null) return true;
        String valor = normalizarEncabezado(parcial).replace("_", "");
        return switch (esperado) {
            case PRIMER_PARCIAL -> Set.of("1p", "1erparcial", "primerparcial").contains(valor);
            case SEGUNDO_PARCIAL -> Set.of("2p", "2doparcial", "segundoparcial").contains(valor);
            case FINAL -> Set.of("ef", "final", "examenfinal").contains(valor);
            case SEGUNDA_INSTANCIA -> Set.of("2i", "2dainstancia", "segundainstancia").contains(valor);
        };
    }

    private String huellaPregunta(Reactivo reactivo) {
        return normalizarContenido(reactivo.getTipoReactivo() + "|" + Optional.ofNullable(reactivo.getGrupoContexto()).orElse("") + "|" + reactivo.getEnunciado());
    }

    private String normalizarContenido(String valor) {
        return Normalizer.normalize(valor == null ? "" : valor, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .replaceAll("\\s+", " ")
                .trim().toLowerCase(Locale.ROOT);
    }

    private boolean resolverValidarCuotasGrupos() {
        if (configuracionEvaluacionesService != null) {
            try {
                ConfiguracionEvaluacionesDto config = configuracionEvaluacionesService.obtener();
                if (config != null && config.getValidarCuotasGrupos() != null) {
                    return config.getValidarCuotasGrupos();
                }
            } catch (Exception e) {
                log.warn("No se pudo obtener la configuración institucional para validar cuotas de grupos: {}", e.getMessage());
            }
        }
        return true;
    }

    private String resolverClaveParcial(TipoParcial tipoParcial) {
        if (tipoParcial == null) return "1P";
        return switch (tipoParcial) {
            case PRIMER_PARCIAL -> "1P";
            case SEGUNDO_PARCIAL -> "2P";
            case FINAL -> "FINAL";
            case SEGUNDA_INSTANCIA -> "2DA_INSTANCIA";
        };
    }

    private void validarCuotas(TipoParcial tipoParcial, int faciles, int medias, int dificiles, int g1, int g2, int g3, int total, boolean validarGrupos, List<String> errores) {
        boolean usaCuotasCientoVeinte = tipoParcial == TipoParcial.FINAL || tipoParcial == TipoParcial.SEGUNDA_INSTANCIA;
        int totalReq = usaCuotasCientoVeinte ? 120 : TOTAL_REQUERIDO;
        int facilesReq = usaCuotasCientoVeinte ? 30 : CUOTA_FACILES;
        int mediasReq = usaCuotasCientoVeinte ? 60 : CUOTA_MEDIAS;
        int dificilesReq = usaCuotasCientoVeinte ? 30 : CUOTA_DIFICILES;
        int g1Req = usaCuotasCientoVeinte ? 30 : CUOTA_GRUPO_1;
        int g2Req = usaCuotasCientoVeinte ? 60 : CUOTA_GRUPO_2;
        int g3Req = usaCuotasCientoVeinte ? 30 : CUOTA_GRUPO_3;

        if (configuracionEvaluacionesService != null) {
            try {
                ConfiguracionEvaluacionesDto cfg = configuracionEvaluacionesService.obtener();
                if (cfg != null && cfg.getEstructuraPreguntas() != null) {
                    String clave = resolverClaveParcial(tipoParcial);
                    ConfiguracionParcialDto parcialDto = cfg.getEstructuraPreguntas().get(clave);
                    if (parcialDto != null) {
                        if (parcialDto.getBancoTotal() != null && parcialDto.getBancoTotal() > 0) {
                            totalReq = parcialDto.getBancoTotal();
                        }
                        if (parcialDto.getBancoFacil() != null && parcialDto.getBancoFacil() >= 0) {
                            facilesReq = parcialDto.getBancoFacil();
                        }
                        if (parcialDto.getBancoMedio() != null && parcialDto.getBancoMedio() >= 0) {
                            mediasReq = parcialDto.getBancoMedio();
                        }
                        if (parcialDto.getBancoDificil() != null && parcialDto.getBancoDificil() >= 0) {
                            dificilesReq = parcialDto.getBancoDificil();
                        }
                        if (parcialDto.getBancoG1() != null && parcialDto.getBancoG1() >= 0) {
                            g1Req = parcialDto.getBancoG1();
                        }
                        if (parcialDto.getBancoG2() != null && parcialDto.getBancoG2() >= 0) {
                            g2Req = parcialDto.getBancoG2();
                        }
                        if (parcialDto.getBancoG3() != null && parcialDto.getBancoG3() >= 0) {
                            g3Req = parcialDto.getBancoG3();
                        }
                    }
                }
            } catch (Exception e) {
                log.warn("No se pudo obtener la configuración de estructura de preguntas para validar cuotas: {}", e.getMessage());
            }
        }

        if (total < totalReq) {
            errores.add("El banco debe tener como mínimo " + totalReq + " preguntas; se encontraron " + total);
        }
        if (faciles < facilesReq) {
            errores.add("Debe haber como mínimo " + facilesReq + " preguntas fáciles; se encontraron " + faciles);
        }
        if (medias < mediasReq) {
            errores.add("Debe haber como mínimo " + mediasReq + " preguntas medias; se encontraron " + medias);
        }
        if (dificiles < dificilesReq) {
            errores.add("Debe haber como mínimo " + dificilesReq + " preguntas difíciles; se encontraron " + dificiles);
        }

        if (validarGrupos) {
            if (g1 < g1Req) {
                errores.add("Debe haber como mínimo " + g1Req + " preguntas del Grupo 1 (Falso y Verdadero / Premisas); se encontraron " + g1);
            }
            if (g2 < g2Req) {
                errores.add("Debe haber como mínimo " + g2Req + " preguntas del Grupo 2 (Selección de la mejor respuesta); se encontraron " + g2);
            }
            if (g3 < g3Req) {
                errores.add("Debe haber como mínimo " + g3Req + " preguntas del Grupo 3 (Emparejamiento y Casos o Problemas); se encontraron " + g3);
            }
        }
    }

    /**
     * Las filas madre de casos/emparejamientos solo aportan contexto al banco.
     * Las preguntas respondibles son sus subítems u opciones relacionadas.
     */
    private boolean esPreguntaContable(Reactivo reactivo) {
        return reactivo != null
                && !Set.of("CASO_CLINICO_TRONCO", "EMPAREJAMIENTO_TRONCO")
                .contains(reactivo.getTipoReactivo());
    }

    private int contarPreguntasContables(List<Reactivo> reactivos) {
        return (int) reactivos.stream().filter(this::esPreguntaContable).count();
    }

    private int contarPorDificultad(List<Reactivo> reactivos, int dificultad) {
        return (int) reactivos.stream()
                .filter(this::esPreguntaContable)
                .filter(reactivo -> Objects.equals(reactivo.getNivelDificultad(), dificultad))
                .count();
    }

    private String normalizarTipo(String tipo) {
        String tipoCanonico = Normalizer.normalize(tipo == null ? "" : tipo, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .trim()
                .toUpperCase(Locale.ROOT)
                .replaceAll("[^A-Z0-9]+", "_")
                .replaceAll("^_|_$", "");

        return switch (tipoCanonico) {
            case "SELECCION_SIMPLE", "SELECCION_UNICA", "SELECCION_MEJOR_RESPUESTA",
                    "SELECCION_DE_LA_MEJOR_RESPUESTA" -> "SELECCION_MEJOR_RESPUESTA";
            case "FALSO_VERDADERO", "VERDADERO_O_FALSO_SIMPLE" -> "VERDADERO_O_FALSO_SIMPLE";
            case "PREGUNTA_CON_CLAVE", "VERDADERO_O_FALSO_COMPLEJAS" -> "VERDADERO_O_FALSO_COMPLEJAS";
            case "RESPUESTA_COMPUESTA", "RESPUESTA_PREMISAS_ABCD",
                    "RESPUESTA_A_B_AMBAS_NINGUNA" -> "RESPUESTA_PREMISAS_ABCD";
            case "ITEMS_AGRUPADOS_POR_CASO_CLINICO_O_PROBLEMA", "CASO_CLINICO_TRONCO", "CASO_CLINICO" -> "CASO_CLINICO_TRONCO";
            case "PROBLEMA", "SUBPROBLEMA", "SUBITEM_CASO", "SUBITEM_DE_CASO", "SUBITEM_DE_CASO_O_PROBLEMA" -> "SUBITEM_CASO";
            case "EMPAREJAMIENTO_AMPLIADO", "EMPAREJAMIENTO_DE_CONCEPTOS", "EMPAREJAMIENTO_TRONCO" -> "EMPAREJAMIENTO_TRONCO";
            case "EMPAREJAMIENTO", "OPCION_EMPAREJAMIENTO" -> "OPCION_EMPAREJAMIENTO";
            case "OPCION_DE_EMPAREJAMIENTO_AMPLIADO" -> "OPCION_EMPAREJAMIENTO";
            default -> null;
        };
    }

    private void sanitizarFormulas(Workbook workbook) {
        if (workbook == null) return;
        for (Sheet s : workbook) {
            for (Row r : s) {
                for (Cell c : r) {
                    if (c.getCellType() == CellType.FORMULA) {
                        try {
                            String f = c.getCellFormula();
                            if (f != null && f.contains("[")) {
                                String limpia = f.replaceAll("\\[[^\\]]+\\]", "");
                                c.setCellFormula(limpia);
                            }
                        } catch (Throwable ignored) {
                        }
                    }
                }
            }
        }
    }

    private String getCellString(Cell cell, FormulaEvaluator evaluador) {
        if (cell == null) return "";
        DataFormatter formatter = new DataFormatter(Locale.ROOT);
        formatter.setUseCachedValuesForFormulaCells(true);

        if (evaluador != null) {
            try {
                String val = formatter.formatCellValue(cell, evaluador);
                if (val != null) {
                    String trimmed = val.trim();
                    if (!ERRORES_FORMULA.contains(trimmed)) {
                        return trimmed;
                    }
                }
            } catch (Throwable t) {
            }
        }

        if (cell.getCellType() == CellType.FORMULA) {
            try {
                return switch (cell.getCachedFormulaResultType()) {
                    case STRING -> cell.getStringCellValue() != null ? cell.getStringCellValue().trim() : "";
                    case NUMERIC -> formatter.formatCellValue(cell).trim();
                    case BOOLEAN -> String.valueOf(cell.getBooleanCellValue()).trim();
                    case ERROR -> "";
                    default -> formatter.formatCellValue(cell).trim();
                };
            } catch (Throwable tCached) {
                // Fallback si la celda de formula presenta inconsistencia de cache
            }
        }

        if (cell.getCellType() == CellType.FORMULA) {
            try {
                if (cell instanceof org.apache.poi.xssf.usermodel.XSSFCell xcell && xcell.getRawValue() != null) {
                    return xcell.getRawValue().trim();
                }
            } catch (Throwable ignored) {
            }
            try {
                String str = cell.getStringCellValue();
                if (str != null && !str.isBlank() && !str.startsWith("=")) return str.trim();
            } catch (Throwable ignored) {
            }
            return "";
        }

        try {
            return formatter.formatCellValue(cell).trim();
        } catch (Throwable ex) {
            try {
                return cell.getStringCellValue() != null ? cell.getStringCellValue().trim() : "";
            } catch (Throwable ex2) {
                return "";
            }
        }
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "[]";
        }
    }

    private String calcularSha256(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder hexString = new StringBuilder();
            for (byte b : hash) {
                hexString.append(String.format("%02x", b));
            }
            return hexString.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("SHA-256 no disponible", e);
        }
    }

    private record FilaEstructura(int fila, String tipo, String grupo) {
    }
}
