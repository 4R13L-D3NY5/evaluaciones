package com.xpertiflow.evaluaciones.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.xpertiflow.evaluaciones.api.dto.AjustarCalificacionOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.AnulacionPreguntaOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.AnulacionPreguntaOmrResponseDto;
import com.xpertiflow.evaluaciones.api.dto.CalificacionOmrResponseDto;
import com.xpertiflow.evaluaciones.api.dto.RecalificarOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.ReprogramacionOmrRequestDto;
import com.xpertiflow.evaluaciones.config.AppProperties;
import com.xpertiflow.evaluaciones.domain.entity.AnulacionPreguntaOmr;
import com.xpertiflow.evaluaciones.domain.entity.AuditoriaEvaluacion;
import com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr;
import com.xpertiflow.evaluaciones.domain.entity.ExamenVariante;
import com.xpertiflow.evaluaciones.domain.entity.LoteCartillasOmr;
import com.xpertiflow.evaluaciones.domain.entity.MapeoEstudianteVariante;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import com.xpertiflow.evaluaciones.domain.enums.ModalidadExamen;
import com.xpertiflow.evaluaciones.domain.repository.*;
import com.xpertiflow.evaluaciones.security.BancoCifradoService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OmrProcesamientoServiceTest {

    @Mock
    private RabbitTemplate rabbitTemplate;
    @Mock
    private AppProperties appProperties;
    @Mock
    private CalificacionOmrRepository calificacionRepository;
    @Mock
    private AuditoriaEvaluacionRepository auditoriaRepository;
    @Mock
    private AnulacionPreguntaOmrRepository anulacionRepository;
    @Mock
    private ConfiguracionOmrRepository configuracionRepository;
    @Mock
    private MapeoEstudianteVarianteRepository mapeoRepository;
    @Mock
    private ExamenVarianteRepository varianteRepository;
    @Mock
    private RolExamenRepository rolExamenRepository;
    @Mock
    private LoteCartillasOmrRepository loteCartillasRepository;
    @Mock
    private BancoCifradoService cifradoService;
    @Mock
    private PatronOmrPdfService patronOmrPdfService;
    @Mock
    private PoliticaTiempoEvaluacionesService politicaTiempoEvaluacionesService;
    @Mock
    private ReprogramacionAgendaSyncService reprogramacionAgendaSyncService;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private OmrProcesamientoService service;

    private String rolId;
    private RolExamen rol;
    private Authentication auth;

    @BeforeEach
    void setUp() {
        service = new OmrProcesamientoService(
                rabbitTemplate,
                objectMapper,
                appProperties,
                calificacionRepository,
                auditoriaRepository,
                anulacionRepository,
                configuracionRepository,
                mapeoRepository,
                varianteRepository,
                rolExamenRepository,
                loteCartillasRepository,
                cifradoService,
                patronOmrPdfService,
                politicaTiempoEvaluacionesService,
                reprogramacionAgendaSyncService
        );

        rolId = UUID.randomUUID().toString();
        rol = RolExamen.builder()
                .id(rolId)
                .estadoFlujo(EstadoFlujo.CALIFICADO)
                .modalidad(ModalidadExamen.PRESENCIAL_CARTILLA)
                .sedeCodigo("CBB")
                .sedeNombre("COCHABAMBA")
                .carreraCodigo("SIS")
                .carreraNombre("INGENIERIA DE SISTEMAS")
                .materiaCodigo("MAT-101")
                .materiaNombre("CALCULO I")
                .build();

        auth = new UsernamePasswordAuthenticationToken(
                "responsable.eval",
                "secret",
                List.of(new SimpleGrantedAuthority("ROLE_RESPONSABLE_EVALUACIONES"))
        );
    }

    @Test
    void anularExamenEstudiante_marcaAnuladoYNotasCero() {
        CalificacionOmr calificacion = new CalificacionOmr();
        calificacion.setId(100L);
        calificacion.setRolExamenId(rolId);
        calificacion.setCodigoEstudiante("EST-12345");
        calificacion.setEstudianteNombreCompleto("JUAN PEREZ");
        calificacion.setLetraVariante("A");
        calificacion.setTotalReactivos(30);
        calificacion.setAciertos(25);
        calificacion.setFallos(5);
        calificacion.setBlancos(0);
        calificacion.setDoblesMarcas(0);
        calificacion.setNotaSobre60(new BigDecimal("50.00"));
        calificacion.setNotaSobre100(new BigDecimal("83.33"));
        calificacion.setEstadoCalificacion("APROBADO");
        calificacion.setRespuestasDetectadasJson("{\"1\":\"A\",\"2\":\"B\"}");

        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));
        when(calificacionRepository.findByRolExamenIdAndCodigoEstudiante(rolId, "EST-12345"))
                .thenReturn(Optional.of(calificacion));
        when(calificacionRepository.save(any(CalificacionOmr.class))).thenAnswer(i -> i.getArgument(0));

        CalificacionOmrResponseDto response = service.anularExamenEstudiante(
                rolId, "EST-12345", true, "Cartilla adulterada con borrones sospechosos", auth, "127.0.0.1");

        assertThat(response).isNotNull();
        assertThat(response.getEstadoCalificacion()).isEqualTo("ANULADO");
        assertThat(response.getNotaSobre60()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(response.getNotaSobre100()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(response.getAciertos()).isZero();

        ArgumentCaptor<AuditoriaEvaluacion> auditoriaCaptor = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(auditoriaCaptor.capture());
        assertThat(auditoriaCaptor.getValue().getAccion()).isEqualTo("EXAMEN_ESTUDIANTE_ANULADO");
        assertThat(auditoriaCaptor.getValue().getUsuario()).isEqualTo("responsable.eval");
        assertThat(auditoriaCaptor.getValue().getIpOrigen()).isEqualTo("127.0.0.1");
    }

    @Test
    void anularExamenEstudiante_permitePersonalEvaluaciones() {
        CalificacionOmr calificacion = new CalificacionOmr();
        calificacion.setId(101L);
        calificacion.setRolExamenId(rolId);
        calificacion.setCodigoEstudiante("EST-67890");
        calificacion.setEstudianteNombreCompleto("MARIA LOPEZ");
        calificacion.setLetraVariante("B");
        calificacion.setTotalReactivos(30);
        calificacion.setAciertos(20);
        calificacion.setFallos(10);
        calificacion.setBlancos(0);
        calificacion.setDoblesMarcas(0);
        calificacion.setNotaSobre60(new BigDecimal("40.00"));
        calificacion.setNotaSobre100(new BigDecimal("66.67"));
        calificacion.setEstadoCalificacion("APROBADO");
        calificacion.setRespuestasDetectadasJson("{\"1\":\"B\",\"2\":\"C\"}");

        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));
        when(calificacionRepository.findByRolExamenIdAndCodigoEstudiante(rolId, "EST-67890"))
                .thenReturn(Optional.of(calificacion));
        when(calificacionRepository.save(any(CalificacionOmr.class))).thenAnswer(i -> i.getArgument(0));

        Authentication authPersonal = new UsernamePasswordAuthenticationToken(
                "operador.campus",
                "secret",
                List.of(new SimpleGrantedAuthority("ROLE_PERSONAL_EVALUACIONES"))
        );

        CalificacionOmrResponseDto response = service.anularExamenEstudiante(
                rolId, "EST-67890", true, "Cartilla dañada o anulada en mesa", authPersonal, "10.0.0.5");

        assertThat(response).isNotNull();
        assertThat(response.getEstadoCalificacion()).isEqualTo("ANULADO");
        assertThat(response.getNotaSobre60()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(response.getNotaSobre100()).isEqualByComparingTo(BigDecimal.ZERO);

        ArgumentCaptor<AuditoriaEvaluacion> auditoriaCaptor = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(auditoriaCaptor.capture());
        assertThat(auditoriaCaptor.getValue().getAccion()).isEqualTo("EXAMEN_ESTUDIANTE_ANULADO");
        assertThat(auditoriaCaptor.getValue().getUsuario()).isEqualTo("operador.campus");
        assertThat(auditoriaCaptor.getValue().getIpOrigen()).isEqualTo("10.0.0.5");
    }

    @Test
    void anularExamenEstudiante_deniegaRolNoAutorizado() {
        Authentication authDocente = new UsernamePasswordAuthenticationToken(
                "docente.titular",
                "secret",
                List.of(new SimpleGrantedAuthority("ROLE_DOCENTE"))
        );

        assertThatThrownBy(() -> service.anularExamenEstudiante(
                rolId, "EST-12345", true, "Intento de anulación sin permiso", authDocente, "127.0.0.1"))
                .isInstanceOf(AccessDeniedException.class)
                .hasMessageContaining("Solo el personal o responsable de evaluaciones o el administrador pueden realizar esta acción");
    }

    @Test
    void recalificarEvaluacion_registraAuditoriaYUsuario() {
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));
        when(varianteRepository.findByRolExamenId(rolId)).thenReturn(Collections.emptyList());
        when(calificacionRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolId)).thenReturn(Collections.emptyList());

        RecalificarOmrRequestDto req = new RecalificarOmrRequestDto();
        req.setMotivo("Recalificación solicitada tras corrección de clave");

        List<CalificacionOmrResponseDto> resultado = service.recalificarEvaluacion(
                rolId, req, auth, "192.168.1.50");

        assertThat(resultado).isEmpty();

        ArgumentCaptor<AuditoriaEvaluacion> captor = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(captor.capture());
        assertThat(captor.getValue().getAccion()).isEqualTo("RECALIFICACION_OMR");
        assertThat(captor.getValue().getUsuario()).isEqualTo("responsable.eval");
        assertThat(captor.getValue().getIpOrigen()).isEqualTo("192.168.1.50");
        assertThat(captor.getValue().getDetallesJson()).contains("Recalificación solicitada");
    }

    @Test
    void consultarPatronCalificado_enEstadoProgramado_lanzaIllegalStateException() {
        rol.setEstadoFlujo(EstadoFlujo.PROGRAMADO);
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));

        org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class, () ->
                service.consultarPatronCalificado(rolId, auth));
    }

    @Test
    void consultarPatronCalificado_enEstadoEntregado_lanzaIllegalStateException() {
        rol.setEstadoFlujo(EstadoFlujo.ENTREGADO);
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));

        IllegalStateException ex = org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class, () ->
                service.consultarPatronCalificado(rolId, auth));
        assertThat(ex.getMessage()).contains("El patrón solo puede consultarse una vez que el examen ha sido devuelto");
    }

    @Test
    void consultarPatronCalificado_enEstadoDevuelto_validaEstadoFlujoCorrectamente() {
        rol.setEstadoFlujo(EstadoFlujo.DEVUELTO);
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));
        when(varianteRepository.findByRolExamenId(rolId)).thenReturn(Collections.emptyList());

        // Al pasar la verificación de estado DEVUELTO, prosigue a verificar variantes persistidas
        IllegalStateException ex = org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class, () ->
                service.consultarPatronCalificado(rolId, auth));
        assertThat(ex.getMessage()).isEqualTo("No existe un patrón persistido para esta evaluación.");
    }

    @Test
    void consultarPatronCalificado_enEstadoConfirmado_validaEstadoFlujoCorrectamente() {
        rol.setEstadoFlujo(EstadoFlujo.CONFIRMADO);
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));
        when(varianteRepository.findByRolExamenId(rolId)).thenReturn(Collections.emptyList());

        IllegalStateException ex = org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class, () ->
                service.consultarPatronCalificado(rolId, auth));
        assertThat(ex.getMessage()).isEqualTo("No existe un patrón persistido para esta evaluación.");
    }

    @Test
    void anularPregunta_nuevaPregunta_guardaCorrectamenteYRecalcula() {
        ExamenVariante varianteA = new ExamenVariante();
        varianteA.setId("VAR-1");
        varianteA.setRolExamenId(rolId);
        varianteA.setLetraVariante("A");
        varianteA.setContenidoSeguroCifrado("cifrado");
        varianteA.setTotalPreguntas(3);

        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));
        when(varianteRepository.findByRolExamenIdAndLetraVariante(rolId, "A")).thenReturn(Optional.of(varianteA));
        when(cifradoService.descifrarTexto(any(), any()))
                .thenReturn("{\"patronClavesJson\":\"{\\\"1\\\":\\\"A\\\",\\\"2\\\":\\\"B\\\",\\\"3\\\":\\\"C\\\"}\"}");
        when(anulacionRepository.findFirstByRolExamenIdAndLetraVarianteAndNumeroPreguntaOrderByIdDesc(rolId, "A", 2))
                .thenReturn(Optional.empty());
        when(anulacionRepository.save(any(AnulacionPreguntaOmr.class))).thenAnswer(i -> {
            AnulacionPreguntaOmr a = i.getArgument(0);
            a.setId(99L);
            return a;
        });
        when(anulacionRepository.findByRolExamenIdAndLetraVarianteAndActivoTrueOrderByNumeroPreguntaAsc(rolId, "A"))
                .thenReturn(List.of(AnulacionPreguntaOmr.builder().id(99L).rolExamenId(rolId).letraVariante("A").numeroPregunta(2).activo(true).build()));
        when(calificacionRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolId))
                .thenReturn(Collections.emptyList());

        AnulacionPreguntaOmrRequestDto req = new AnulacionPreguntaOmrRequestDto();
        req.setLetraVariante("A");
        req.setNumeroPregunta(2);
        req.setMotivo("Error de tipografía en el enunciado");
        req.setPropagarVariantes(false);

        AnulacionPreguntaOmrResponseDto response = service.anularPregunta(rolId, req, auth, "127.0.0.1");

        assertThat(response).isNotNull();
        assertThat(response.getId()).isEqualTo(99L);
        assertThat(response.getNumeroPregunta()).isEqualTo(2);
        assertThat(response.getLetraVariante()).isEqualTo("A");
        assertThat(response.isActivo()).isTrue();

        ArgumentCaptor<AnulacionPreguntaOmr> anulacionCaptor = ArgumentCaptor.forClass(AnulacionPreguntaOmr.class);
        verify(anulacionRepository).save(anulacionCaptor.capture());
        assertThat(anulacionCaptor.getValue().isActivo()).isTrue();
        assertThat(anulacionCaptor.getValue().getMotivo()).isEqualTo("Error de tipografía en el enunciado");

        ArgumentCaptor<AuditoriaEvaluacion> auditoriaCaptor = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(auditoriaCaptor.capture());
        assertThat(auditoriaCaptor.getValue().getAccion()).isEqualTo("PREGUNTA_OMR_ANULADA");
    }

    @Test
    void anularPregunta_preguntaYaAnulada_lanzaIllegalArgumentException() {
        ExamenVariante varianteA = new ExamenVariante();
        varianteA.setId("VAR-1");
        varianteA.setRolExamenId(rolId);
        varianteA.setLetraVariante("A");
        varianteA.setContenidoSeguroCifrado("cifrado");
        varianteA.setTotalPreguntas(3);

        AnulacionPreguntaOmr existente = AnulacionPreguntaOmr.builder()
                .id(50L)
                .rolExamenId(rolId)
                .letraVariante("A")
                .numeroPregunta(2)
                .activo(true)
                .build();

        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));
        when(varianteRepository.findByRolExamenIdAndLetraVariante(rolId, "A")).thenReturn(Optional.of(varianteA));
        when(cifradoService.descifrarTexto(any(), any()))
                .thenReturn("{\"patronClavesJson\":\"{\\\"1\\\":\\\"A\\\",\\\"2\\\":\\\"B\\\",\\\"3\\\":\\\"C\\\"}\"}");
        when(anulacionRepository.findFirstByRolExamenIdAndLetraVarianteAndNumeroPreguntaOrderByIdDesc(rolId, "A", 2))
                .thenReturn(Optional.of(existente));

        AnulacionPreguntaOmrRequestDto req = new AnulacionPreguntaOmrRequestDto();
        req.setLetraVariante("A");
        req.setNumeroPregunta(2);
        req.setMotivo("Error en la pregunta");

        org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class, () ->
                service.anularPregunta(rolId, req, auth, "127.0.0.1"));
    }

    @Test
    void registrarReprogramacionEstudiante_casoExitoso() {
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));

        MapeoEstudianteVariante mapeo = new MapeoEstudianteVariante();
        mapeo.setRolExamenId(rolId);
        mapeo.setCodigoEstudiante("EST-100");
        mapeo.setNombres("Juan");
        mapeo.setApellidoPaterno("Pérez");
        mapeo.setApellidoMaterno("López");
        mapeo.setLetraVariante("A");
        when(mapeoRepository.findByRolExamenIdAndCodigoEstudiante(rolId, "EST-100"))
                .thenReturn(Optional.of(mapeo));

        when(calificacionRepository.findByRolExamenIdAndCodigoEstudiante(rolId, "EST-100"))
                .thenReturn(Optional.empty());

        when(calificacionRepository.save(any(CalificacionOmr.class))).thenAnswer(i -> i.getArgument(0));

        ReprogramacionOmrRequestDto req = ReprogramacionOmrRequestDto.builder()
                .notaSobre100(new BigDecimal("80.00"))
                .fechaExamenReprogramado(LocalDate.of(2026, 9, 27))
                .motivo("Examen oral tomado tras cancelación de arancel de reprogramación")
                .comprobantePago("REC-12345")
                .observaciones("Evaluado oralmente sobre temas de la unidad 1 a 3")
                .build();

        CalificacionOmrResponseDto resp = service.registrarReprogramacionEstudiante(
                rolId, "EST-100", req, auth, "127.0.0.1");

        assertThat(resp).isNotNull();
        assertThat(resp.getCodigoEstudiante()).isEqualTo("EST-100");
        assertThat(resp.getNotaSobre100()).isEqualByComparingTo("80.00");
        assertThat(resp.getNotaSobre60()).isEqualByComparingTo("48.00");
        assertThat(resp.getEstadoCalificacion()).isEqualTo("APROBADO");
        assertThat(resp.getEsReprogramado()).isTrue();
        assertThat(resp.getFechaExamenReprogramado()).isEqualTo(LocalDate.of(2026, 9, 27));
        assertThat(resp.getMotivoReprogramacion()).contains("Examen oral");

        ArgumentCaptor<CalificacionOmr> califCaptor = ArgumentCaptor.forClass(CalificacionOmr.class);
        verify(calificacionRepository).save(califCaptor.capture());
        assertThat(califCaptor.getValue().getEsReprogramado()).isTrue();
        assertThat(califCaptor.getValue().getNotaSobre60()).isEqualByComparingTo("48.00");

        ArgumentCaptor<AuditoriaEvaluacion> audCaptor = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(audCaptor.capture());
        assertThat(audCaptor.getValue().getAccion()).isEqualTo("REPROGRAMACION_EXAMEN_ORAL");
    }

    @Test
    void revertirReprogramacionEstudiante_casoExitoso() {
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));

        CalificacionOmr calificacion = new CalificacionOmr();
        calificacion.setId(10L);
        calificacion.setRolExamenId(rolId);
        calificacion.setCodigoEstudiante("EST-100");
        calificacion.setEstudianteNombreCompleto("Juan Pérez López");
        calificacion.setLetraVariante("A");
        calificacion.setEsReprogramado(true);
        calificacion.setFechaExamenReprogramado(LocalDate.of(2026, 9, 27));
        calificacion.setMotivoReprogramacion("Examen oral");
        calificacion.setRespuestasDetectadasJson("{\"tipo\":\"EXAMEN_ORAL_REPROGRAMADO\"}");

        when(calificacionRepository.findByRolExamenIdAndCodigoEstudiante(rolId, "EST-100"))
                .thenReturn(Optional.of(calificacion));
        when(calificacionRepository.save(any(CalificacionOmr.class))).thenAnswer(i -> i.getArgument(0));

        CalificacionOmrResponseDto resp = service.revertirReprogramacionEstudiante(
                rolId, "EST-100", auth, "127.0.0.1");

        assertThat(resp).isNotNull();
        assertThat(resp.getEsReprogramado()).isFalse();
        assertThat(resp.getFechaExamenReprogramado()).isNull();
        assertThat(resp.getMotivoReprogramacion()).isNull();

        ArgumentCaptor<AuditoriaEvaluacion> audCaptor = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(audCaptor.capture());
        assertThat(audCaptor.getValue().getAccion()).isEqualTo("REPROGRAMACION_EXAMEN_REVERTIDA");
    }

    private MockMultipartFile crearPdfDePaginas(int cantidad) throws IOException {
        try (PDDocument doc = new PDDocument()) {
            for (int i = 0; i < cantidad; i++) {
                doc.addPage(new PDPage());
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            doc.save(baos);
            return new MockMultipartFile("archivo", "escaneado.pdf", "application/pdf", baos.toByteArray());
        }
    }

    @Test
    void validarCantidadPaginas_priorizaExamenesGeneradosFrenteALoteOMatricula() throws Exception {
        rol.setEstudiantesInscritosCount(36);

        LoteCartillasOmr lote = new LoteCartillasOmr();
        lote.setTotalCartillas(36);
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));

        List<MapeoEstudianteVariante> mapeos = new ArrayList<>();
        for (int i = 1; i <= 35; i++) {
            MapeoEstudianteVariante m = new MapeoEstudianteVariante();
            m.setRolExamenId(rolId);
            m.setCodigoEstudiante("EST-" + i);
            m.setCuadernilloIndividualPdf("/storage/generados/" + rolId + "/MAT-101_Examenes_Oficiales.pdf");
            mapeos.add(m);
        }
        when(mapeoRepository.findByRolExamenId(rolId)).thenReturn(mapeos);

        Path tempDir = Files.createTempDirectory("omr_test_");
        AppProperties.Storage storage = new AppProperties.Storage();
        storage.setBasePath(tempDir.toString());
        when(appProperties.getStorage()).thenReturn(storage);

        MockMultipartFile archivo35 = crearPdfDePaginas(35);
        var resp = service.solicitar(rolId, archivo35);

        assertThat(resp).isNotNull();
        assertThat(resp.path("jobId").asText()).isNotBlank();
        assertThat(resp.path("estado").asText()).isEqualTo("EN_COLA");
        verify(rabbitTemplate).convertAndSend(eq("evaluaciones.omr.procesar"), any(String.class));
    }

    @Test
    void validarCantidadPaginas_rechazaSiDifiereDeExamenesGenerados() throws Exception {
        rol.setEstudiantesInscritosCount(36);
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));

        List<MapeoEstudianteVariante> mapeos = new ArrayList<>();
        for (int i = 1; i <= 35; i++) {
            MapeoEstudianteVariante m = new MapeoEstudianteVariante();
            m.setRolExamenId(rolId);
            m.setCodigoEstudiante("EST-" + i);
            m.setCuadernilloIndividualPdf("/storage/generados/" + rolId + "/MAT-101_Examenes_Oficiales.pdf");
            mapeos.add(m);
        }
        when(mapeoRepository.findByRolExamenId(rolId)).thenReturn(mapeos);

        MockMultipartFile archivo36 = crearPdfDePaginas(36);

        assertThatThrownBy(() -> service.solicitar(rolId, archivo36))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("36 páginas")
                .hasMessageContaining("35 cartillas generadas para los exámenes oficiales en la base de datos");
    }

    @Test
    void validarCantidadPaginas_rechazaSiFaltaUnaCartilla() throws Exception {
        rol.setEstudiantesInscritosCount(36);
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));

        List<MapeoEstudianteVariante> mapeos = new ArrayList<>();
        for (int i = 1; i <= 35; i++) {
            MapeoEstudianteVariante m = new MapeoEstudianteVariante();
            m.setRolExamenId(rolId);
            m.setCodigoEstudiante("EST-" + i);
            m.setCuadernilloIndividualPdf("/storage/generados/" + rolId + "/MAT-101_Examenes_Oficiales.pdf");
            mapeos.add(m);
        }
        when(mapeoRepository.findByRolExamenId(rolId)).thenReturn(mapeos);

        MockMultipartFile archivo34 = crearPdfDePaginas(34);

        assertThatThrownBy(() -> service.solicitar(rolId, archivo34))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("34 páginas")
                .hasMessageContaining("35 cartillas generadas para los exámenes oficiales en la base de datos");
    }
    @Test
    void recalificarEvaluacion_permitePersonalEvaluaciones() {
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));
        when(varianteRepository.findByRolExamenId(rolId)).thenReturn(Collections.emptyList());
        when(calificacionRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolId)).thenReturn(Collections.emptyList());

        Authentication authPersonal = new UsernamePasswordAuthenticationToken(
                "operador.eval",
                "secret",
                List.of(new SimpleGrantedAuthority("ROLE_PERSONAL_EVALUACIONES"))
        );

        RecalificarOmrRequestDto req = new RecalificarOmrRequestDto();
        req.setMotivo("Recalificación por ajuste de cartillas OMR");

        List<CalificacionOmrResponseDto> resultado = service.recalificarEvaluacion(
                rolId, req, authPersonal, "10.0.0.8");

        assertThat(resultado).isEmpty();
        verify(auditoriaRepository).save(any(AuditoriaEvaluacion.class));
    }

    @Test
    void recalificarEvaluacion_deniegaRolNoAutorizado() {
        Authentication authDocente = new UsernamePasswordAuthenticationToken(
                "docente.titular",
                "secret",
                List.of(new SimpleGrantedAuthority("ROLE_DOCENTE"))
        );

        RecalificarOmrRequestDto req = new RecalificarOmrRequestDto();
        req.setMotivo("Intento de recalificación no autorizado");

        assertThatThrownBy(() -> service.recalificarEvaluacion(
                rolId, req, authDocente, "10.0.0.8"))
                .isInstanceOf(AccessDeniedException.class)
                .hasMessageContaining("Solo el personal o responsable de evaluaciones o el administrador pueden realizar esta acción");
    }

    @Test
    void ajustarCalificacion_ajusteManual_deniegaRolNoAutorizado() {
        Authentication authDocente = new UsernamePasswordAuthenticationToken(
                "docente.titular",
                "secret",
                List.of(new SimpleGrantedAuthority("ROLE_DOCENTE"))
        );

        AjustarCalificacionOmrRequestDto req = new AjustarCalificacionOmrRequestDto();
        req.setAjusteManual(true);
        req.setCodigoEstudiante("EST-001");
        req.setRespuestas(java.util.Map.of("1", "A"));

        assertThatThrownBy(() -> service.ajustarCalificacion(
                rolId, req, authDocente, "10.0.0.8"))
                .isInstanceOf(AccessDeniedException.class)
                .hasMessageContaining("Solo el personal o responsable de evaluaciones o el administrador pueden ajustar manualmente los incisos");
    }

    @Test
    void solicitar_conReemplazarPrevias_eliminaSoloNoSincronizadasNiReprogramadasYRegistraAuditoria() throws Exception {
        rol.setEstudiantesInscritosCount(3);
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));

        List<MapeoEstudianteVariante> mapeos = new ArrayList<>();
        for (int i = 1; i <= 3; i++) {
            MapeoEstudianteVariante m = new MapeoEstudianteVariante();
            m.setRolExamenId(rolId);
            m.setCodigoEstudiante("EST-" + i);
            m.setCuadernilloIndividualPdf("/storage/generados/" + rolId + "/MAT-101_Examenes_Oficiales.pdf");
            mapeos.add(m);
        }
        when(mapeoRepository.findByRolExamenId(rolId)).thenReturn(mapeos);

        CalificacionOmr cErronea = new CalificacionOmr();
        cErronea.setRolExamenId(rolId);
        cErronea.setCodigoEstudiante("EST-1");
        cErronea.setSincronizadoSea(false);
        cErronea.setEsReprogramado(false);

        CalificacionOmr cSincronizada = new CalificacionOmr();
        cSincronizada.setRolExamenId(rolId);
        cSincronizada.setCodigoEstudiante("EST-2");
        cSincronizada.setSincronizadoSea(true);
        cSincronizada.setEsReprogramado(false);

        CalificacionOmr cReprogramada = new CalificacionOmr();
        cReprogramada.setRolExamenId(rolId);
        cReprogramada.setCodigoEstudiante("EST-3");
        cReprogramada.setSincronizadoSea(false);
        cReprogramada.setEsReprogramado(true);

        when(calificacionRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolId))
                .thenReturn(List.of(cErronea, cSincronizada, cReprogramada));

        Path tempDir = Files.createTempDirectory("omr_reemplazo_test_");
        AppProperties.Storage storage = new AppProperties.Storage();
        storage.setBasePath(tempDir.toString());
        when(appProperties.getStorage()).thenReturn(storage);

        MockMultipartFile archivo1 = crearPdfDePaginas(1);
        var resp = service.solicitar(rolId, archivo1, "", true, true, auth, "10.0.0.15");

        assertThat(resp.path("estado").asText()).isEqualTo("EN_COLA");

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<CalificacionOmr>> deleteCaptor = ArgumentCaptor.forClass(List.class);
        verify(calificacionRepository).deleteAllInBatch(deleteCaptor.capture());
        assertThat(deleteCaptor.getValue()).containsExactly(cErronea);

        ArgumentCaptor<AuditoriaEvaluacion> audCaptor = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(audCaptor.capture());
        assertThat(audCaptor.getValue().getAccion()).isEqualTo("LIMPIEZA_LOTE_OMR_PREVIO");
        assertThat(audCaptor.getValue().getDetallesJson()).contains("\"eliminadasNoSincronizadas\":1");
        assertThat(audCaptor.getValue().getDetallesJson()).contains("\"conservadasSincronizadasOReprogramadas\":2");
    }

    @Test
    void eliminarCalificacionEstudiante_eliminaNoSincronizadaYRegistraAuditoria() {
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));

        CalificacionOmr cal = new CalificacionOmr();
        cal.setId(55L);
        cal.setRolExamenId(rolId);
        cal.setCodigoEstudiante("1106213");
        cal.setEstudianteNombreCompleto("PONCE ROSALES JOSE ALFREDO");
        cal.setLetraVariante("E");
        cal.setNotaSobre100(new java.math.BigDecimal("20.41"));
        cal.setSincronizadoSea(false);
        cal.setEsReprogramado(false);

        when(calificacionRepository.findByRolExamenIdAndCodigoEstudiante(rolId, "1106213"))
                .thenReturn(Optional.of(cal));

        service.eliminarCalificacionEstudiante(rolId, "1106213", auth, "10.0.0.15");

        verify(calificacionRepository).delete(cal);
        ArgumentCaptor<AuditoriaEvaluacion> audCaptor = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(audCaptor.capture());
        assertThat(audCaptor.getValue().getAccion()).isEqualTo("CALIFICACION_OMR_ELIMINADA");
    }

    @Test
    void eliminarCalificacionEstudiante_rechazaSiYaSincronizadaConSea() {
        when(rolExamenRepository.findById(rolId)).thenReturn(Optional.of(rol));

        CalificacionOmr cal = new CalificacionOmr();
        cal.setRolExamenId(rolId);
        cal.setCodigoEstudiante("1105262");
        cal.setSincronizadoSea(true);

        when(calificacionRepository.findByRolExamenIdAndCodigoEstudiante(rolId, "1105262"))
                .thenReturn(Optional.of(cal));

        assertThatThrownBy(() -> service.eliminarCalificacionEstudiante(rolId, "1105262", auth, "10.0.0.15"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("ya fue sincronizada con el SEA");
    }
}