package com.xpertiflow.evaluaciones.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.xpertiflow.evaluaciones.api.dto.gateway.*;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.SincronizacionNotasSeaReporteDto;
import com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import com.xpertiflow.evaluaciones.domain.enums.ModalidadExamen;
import com.xpertiflow.evaluaciones.domain.repository.*;
import com.xpertiflow.evaluaciones.infrastructure.gateway.UnitepcGatewayClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.Authentication;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SincronizacionNotasSeaServiceTest {

    @Mock
    private RolExamenRepository rolExamenRepository;

    @Mock
    private CalificacionOmrRepository calificacionOmrRepository;

    @Mock
    private NotaDocenteRepository notaDocenteRepository;

    @Mock
    private IntentoExamenVirtualRepository intentoVirtualRepository;

    @Mock
    private SalaExamenVirtualRepository salaVirtualRepository;

    @Mock
    private AuditoriaEvaluacionRepository auditoriaRepository;

    @Mock
    private UnitepcGatewayClient unitepcGatewayClient;

    @Mock
    private com.xpertiflow.evaluaciones.domain.repository.MapeoEstudianteVarianteRepository mapeoRepository;

    @Mock
    private BonificacionExamenService bonificacionExamenService;

    @Spy
    private ObjectMapper objectMapper = new ObjectMapper();

    @InjectMocks
    private SincronizacionNotasSeaService service;

    private Authentication auth;
    private RolExamen rol;
    private String rolExamenId = "ROL-TEST-1P-2026";
    private UUID syllabusId = UUID.randomUUID();
    private UUID groupId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        auth = new TestingAuthenticationToken("admin", "password", "ROLE_ADMINISTRADOR_SISTEMA");

        rol = RolExamen.builder()
                .id(rolExamenId)
                .materiaCodigo("SIS-114")
                .materiaNombre("PROGRAMACIÓN I")
                .grupo("TA-01")
                .sedeCodigo("CBB")
                .sedeNombre("COCHABAMBA")
                .carreraCodigo("SIS")
                .carreraNombre("INGENIERÍA DE SISTEMAS")
                .modalidad(ModalidadExamen.PRESENCIAL_CARTILLA)
                .tipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.PRIMER_PARCIAL)
                .estadoFlujo(EstadoFlujo.CALIFICADO)
                .seaGroupId(groupId.toString())
                .seaSyllabusCourseId(syllabusId.toString())
                .sincronizadoSea(false)
                .build();
    }

    @Test
    @DisplayName("Debe generar la vista previa de notas sobre 100 incluyendo ausentes con 0")
    void testObtenerVistaPrevia() {
        when(rolExamenRepository.findById(rolExamenId)).thenReturn(Optional.of(rol));

        // Estudiante 1 con cartilla calificada
        CalificacionOmr cal1 = new CalificacionOmr();
        cal1.setRolExamenId(rolExamenId);
        cal1.setCodigoEstudiante("1113004");
        cal1.setEstudianteNombreCompleto("CRUZ TICONA PAOLA");
        cal1.setNotaSobre100(new BigDecimal("85.50"));
        cal1.setEstadoCalificacion("CALIFICADO");
        cal1.setEsReprogramado(false);

        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId))
                .thenReturn(List.of(cal1));

        // Nómina oficial con 2 estudiantes (1113004 y 1108137 que estuvo ausente)
        StudentItemDto s1 = new StudentItemDto();
        s1.setStudentCode("1113004");
        s1.setFullName("CRUZ TICONA PAOLA");

        StudentItemDto s2 = new StudentItemDto();
        s2.setStudentCode("1108137");
        s2.setFullName("ALVAREZ GOMEZ JUAN");

        when(unitepcGatewayClient.getStudentsByGroup(groupId.toString()))
                .thenReturn(List.of(s1, s2));

        SincronizacionNotasSeaReporteDto previa = service.obtenerVistaPrevia(rolExamenId, auth);

        assertNotNull(previa);
        assertEquals(2, previa.getTotalEstudiantes());
        assertEquals(syllabusId, previa.getSyllabusCourseId());
        assertEquals(groupId, previa.getGroupId());

        // Verificar que s1 tiene nota 86 (redondeado de 85.50)
        var est1 = previa.getEstudiantes().stream().filter(e -> "1113004".equals(e.getCodigoEstudiante())).findFirst().orElseThrow();
        assertEquals(86, est1.getScore());
        assertEquals(1113004L, est1.getStudentOldCode());

        // Verificar que s2 (ausente) tiene score null (no se inventa 0)
        var est2 = previa.getEstudiantes().stream().filter(e -> "1108137".equals(e.getCodigoEstudiante())).findFirst().orElseThrow();
        assertNull(est2.getScore());
        assertEquals(1108137L, est2.getStudentOldCode());
        assertTrue(est2.getObservacion().contains("Pendiente"));
    }

    @Test
    @DisplayName("Debe sincronizar notas con el Gateway SEA, registrar auditoría y marcar el rol como sincronizado")
    void testSincronizarNotasConSea() {
        when(rolExamenRepository.findById(rolExamenId)).thenReturn(Optional.of(rol));

        CalificacionOmr cal1 = new CalificacionOmr();
        cal1.setRolExamenId(rolExamenId);
        cal1.setCodigoEstudiante("5178397");
        cal1.setEstudianteNombreCompleto("QUISPE MAMANI LUIS");
        cal1.setNotaSobre100(new BigDecimal("72.00"));
        cal1.setEstadoCalificacion("CALIFICADO");
        cal1.setEsReprogramado(false);

        CalificacionOmr cal2Reprog = new CalificacionOmr();
        cal2Reprog.setRolExamenId(rolExamenId);
        cal2Reprog.setCodigoEstudiante("4466316");
        cal2Reprog.setEstudianteNombreCompleto("RODRIGUEZ ANA");
        cal2Reprog.setNotaSobre100(new BigDecimal("90.00"));
        cal2Reprog.setEstadoCalificacion("CALIFICADO");
        cal2Reprog.setEsReprogramado(true);
        cal2Reprog.setFechaExamenReprogramado(LocalDate.of(2026, 9, 28));

        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId))
                .thenReturn(List.of(cal1, cal2Reprog));
        when(calificacionOmrRepository.findByRolExamenIdAndCodigoEstudiante(rolExamenId, "5178397"))
                .thenReturn(Optional.of(cal1));
        when(calificacionOmrRepository.findByRolExamenIdAndCodigoEstudiante(rolExamenId, "4466316"))
                .thenReturn(Optional.of(cal2Reprog));

        when(unitepcGatewayClient.getStudentsByGroup(groupId.toString()))
                .thenReturn(List.of());

        // Respuesta simulada del Gateway SEA
        ResearchStudentEvaluationRegisterResponseDto resp1 = ResearchStudentEvaluationRegisterResponseDto.builder()
                .syllabusCourseId(syllabusId)
                .groupId(groupId)
                .oldCode(5178397L)
                .completed(true)
                .build();

        ResearchStudentEvaluationRegisterResponseDto resp2 = ResearchStudentEvaluationRegisterResponseDto.builder()
                .syllabusCourseId(syllabusId)
                .groupId(groupId)
                .oldCode(4466316L)
                .completed(true)
                .build();

        when(unitepcGatewayClient.registerStudentEvaluations(any(ResearchStudentEvaluationRegisterInputDto.class)))
                .thenReturn(List.of(resp1, resp2));

        SincronizacionNotasSeaReporteDto resultado = service.sincronizarNotasConSea(rolExamenId, auth);

        assertNotNull(resultado);
        assertEquals(2, resultado.getTotalEstudiantes());
        assertEquals(2, resultado.getTotalExitosos());
        assertEquals(0, resultado.getTotalFallidos());

        // Verificar trazabilidad individual en el reporte devuelto
        var estSinc = resultado.getEstudiantes().stream().filter(e -> "5178397".equals(e.getCodigoEstudiante())).findFirst().orElseThrow();
        assertTrue(estSinc.getSincronizadoSea());
        assertNotNull(estSinc.getFechaSincronizacionSea());
        assertEquals("admin", estSinc.getSincronizadoSeaPor());

        // Verificar que la entidad individual CalificacionOmr se actualizó y guardó
        assertTrue(cal1.getSincronizadoSea());
        assertNotNull(cal1.getFechaSincronizacionSea());
        assertEquals("admin", cal1.getSincronizadoSeaPor());
        verify(calificacionOmrRepository).save(cal1);
        verify(calificacionOmrRepository).save(cal2Reprog);

        // Verificar llamada al Gateway con el payload correcto
        ArgumentCaptor<ResearchStudentEvaluationRegisterInputDto> captor = ArgumentCaptor.forClass(ResearchStudentEvaluationRegisterInputDto.class);
        verify(unitepcGatewayClient).registerStudentEvaluations(captor.capture());

        ResearchStudentEvaluationRegisterInputDto enviado = captor.getValue();
        assertEquals(syllabusId, enviado.getSyllabusCourseId());
        assertEquals(groupId, enviado.getGroupId());
        assertEquals(2, enviado.getStudents().size());

        // Verificar que rol quedó marcado como sincronizado
        assertTrue(rol.getSincronizadoSea());
        assertNotNull(rol.getFechaSincronizacionSea());
        assertEquals("admin", rol.getSincronizadoSeaPor());

        verify(rolExamenRepository).save(rol);
        verify(auditoriaRepository).save(any());
    }

    @Test
    @DisplayName("Debe sincronizar de forma incremental: transmitir evaluados y omitir ausentes sin marcarlos como fallidos")
    void testSincronizarNotasConSea_OmiteAusentes() {
        when(rolExamenRepository.findById(rolExamenId)).thenReturn(Optional.of(rol));

        // 1 evaluado con cartilla
        CalificacionOmr cal1 = new CalificacionOmr();
        cal1.setRolExamenId(rolExamenId);
        cal1.setCodigoEstudiante("5178397");
        cal1.setEstudianteNombreCompleto("QUISPE MAMANI LUIS");
        cal1.setNotaSobre100(new BigDecimal("80.00"));
        cal1.setEstadoCalificacion("CALIFICADO");
        cal1.setEsReprogramado(false);

        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId))
                .thenReturn(List.of(cal1));

        // Nómina del gateway con el evaluado y 1 ausente
        StudentItemDto s1 = new StudentItemDto();
        s1.setStudentCode("5178397");
        s1.setFullName("QUISPE MAMANI LUIS");

        StudentItemDto s2Ausente = new StudentItemDto();
        s2Ausente.setStudentCode("9999999");
        s2Ausente.setFullName("PEREZ CARLOS");

        when(unitepcGatewayClient.getStudentsByGroup(groupId.toString()))
                .thenReturn(List.of(s1, s2Ausente));

        // Gateway responde éxito para el único enviado
        ResearchStudentEvaluationRegisterResponseDto resp1 = ResearchStudentEvaluationRegisterResponseDto.builder()
                .syllabusCourseId(syllabusId)
                .groupId(groupId)
                .oldCode(5178397L)
                .completed(true)
                .build();

        when(unitepcGatewayClient.registerStudentEvaluations(any(ResearchStudentEvaluationRegisterInputDto.class)))
                .thenReturn(List.of(resp1));

        SincronizacionNotasSeaReporteDto resultado = service.sincronizarNotasConSea(rolExamenId, auth);

        assertNotNull(resultado);
        assertEquals(2, resultado.getTotalEstudiantes());
        assertEquals(1, resultado.getTotalExitosos());
        assertEquals(0, resultado.getTotalFallidos()); // Ausente NO cuenta como fallido

        // Verificar que el payload enviado al Gateway solo tiene 1 estudiante (el evaluado)
        ArgumentCaptor<ResearchStudentEvaluationRegisterInputDto> captor = ArgumentCaptor.forClass(ResearchStudentEvaluationRegisterInputDto.class);
        verify(unitepcGatewayClient).registerStudentEvaluations(captor.capture());

        ResearchStudentEvaluationRegisterInputDto enviado = captor.getValue();
        assertEquals(1, enviado.getStudents().size());
        assertEquals(5178397L, enviado.getStudents().get(0).getStudentOldCode());
        assertEquals(80, enviado.getStudents().get(0).getScore());

        // Verificar el detalle del ausente
        var estAusente = resultado.getEstudiantes().stream()
                .filter(e -> "9999999".equals(e.getCodigoEstudiante()))
                .findFirst().orElseThrow();
        assertNull(estAusente.getScore());
        assertNull(estAusente.getCompletado());
        assertTrue(estAusente.getObservacion().contains("Pendiente"));
    }

    @Test
    @DisplayName("Debe consultar grupos filtrando por sede, carrera y tipo teórico TA por defecto")
    void testObtenerGruposParaSincronizacionTeoricos() {
        rol.setTipoClase("TA");
        rol.setSincronizadoSea(false);

        RolExamen rolPractico = RolExamen.builder()
                .id("ROL-PRACTICO")
                .materiaCodigo("SIS-114")
                .materiaNombre("PROGRAMACIÓN I")
                .grupo("PA-01")
                .tipoClase("PA")
                .sedeCodigo("CBB")
                .sedeNombre("COCHABAMBA")
                .carreraCodigo("SIS")
                .carreraNombre("INGENIERÍA DE SISTEMAS")
                .modalidad(ModalidadExamen.PRESENCIAL_CARTILLA)
                .estadoFlujo(EstadoFlujo.CALIFICADO)
                .seaGroupId(UUID.randomUUID().toString())
                .seaSyllabusCourseId(UUID.randomUUID().toString())
                .sincronizadoSea(false)
                .build();

        when(rolExamenRepository.findBySedeCodigoAndCarreraCodigo("CBB", "SIS"))
                .thenReturn(List.of(rol, rolPractico));

        CalificacionOmr cal = new CalificacionOmr();
        cal.setCodigoEstudiante("5178397");
        cal.setNotaSobre100(new BigDecimal("85.00"));
        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId))
                .thenReturn(List.of(cal));

        var lista = service.obtenerGruposParaSincronizacion("CBB", "SIS", "TEORICO", "TODOS", auth);

        assertNotNull(lista);
        assertEquals(1, lista.size());
        assertEquals("TA-01", lista.get(0).getGrupo());
        assertTrue(lista.get(0).getEsTeorico());
        assertTrue(lista.get(0).getEsSincronizable());
        assertEquals(1, lista.get(0).getTotalCalificados());
    }

    @Test
    @DisplayName("Debe ejecutar sincronización masiva tolerante a fallos para múltiples grupos")
    void testSincronizarNotasMasivo() {
        when(rolExamenRepository.findById(rolExamenId)).thenReturn(Optional.of(rol));

        CalificacionOmr cal1 = new CalificacionOmr();
        cal1.setCodigoEstudiante("5178397");
        cal1.setNotaSobre100(new BigDecimal("90.00"));
        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId))
                .thenReturn(List.of(cal1));

        ResearchStudentEvaluationRegisterResponseDto resp1 = ResearchStudentEvaluationRegisterResponseDto.builder()
                .syllabusCourseId(syllabusId)
                .groupId(groupId)
                .oldCode(5178397L)
                .completed(true)
                .build();

        when(unitepcGatewayClient.registerStudentEvaluations(any(ResearchStudentEvaluationRegisterInputDto.class)))
                .thenReturn(List.of(resp1));

        var req = new com.xpertiflow.evaluaciones.api.dto.sincronizacion.SincronizacionMasivaRequestDto(List.of(rolExamenId));
        var reporteMasivo = service.sincronizarNotasMasivo(req, auth, "192.168.1.100");

        assertNotNull(reporteMasivo);
        assertEquals(1, reporteMasivo.getTotalGruposSolicitados());
        assertEquals(1, reporteMasivo.getTotalGruposExitosos());
        assertEquals(0, reporteMasivo.getTotalGruposFallidos());
        assertEquals(1, reporteMasivo.getTotalEstudiantesSincronizados());
    }

    @Test
    @DisplayName("Debe generar vista previa en 2da Instancia sin NPE cuando existen estudiantes sin nota o ausentes")
    void testObtenerVistaPrevia_SegundaInstanciaConAusentesYSinNota() {
        rol.setTipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.SEGUNDA_INSTANCIA);
        when(rolExamenRepository.findById(rolExamenId)).thenReturn(Optional.of(rol));

        CalificacionOmr calAprobado = new CalificacionOmr();
        calAprobado.setRolExamenId(rolExamenId);
        calAprobado.setCodigoEstudiante("1113004");
        calAprobado.setEstudianteNombreCompleto("CRUZ TICONA PAOLA");
        calAprobado.setNotaSobre100(new BigDecimal("88.00"));
        calAprobado.setEstadoCalificacion("CALIFICADO");

        CalificacionOmr calAusente = new CalificacionOmr();
        calAusente.setRolExamenId(rolExamenId);
        calAusente.setCodigoEstudiante("1108137");
        calAusente.setEstudianteNombreCompleto("ALVAREZ GOMEZ JUAN");
        calAusente.setNotaSobre100(BigDecimal.ZERO);
        calAusente.setEstadoCalificacion("AUSENTE");

        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId))
                .thenReturn(List.of(calAprobado, calAusente));

        StudentItemDto s1 = new StudentItemDto();
        s1.setStudentCode("1113004");
        s1.setFullName("CRUZ TICONA PAOLA");

        StudentItemDto s2 = new StudentItemDto();
        s2.setStudentCode("1108137");
        s2.setFullName("ALVAREZ GOMEZ JUAN");

        StudentItemDto s3SinCartilla = new StudentItemDto();
        s3SinCartilla.setStudentCode("1109999");
        s3SinCartilla.setFullName("MAMANI QUISPE LUCIA");

        when(unitepcGatewayClient.getStudentsByGroup(groupId.toString()))
                .thenReturn(List.of(s1, s2, s3SinCartilla));

        SincronizacionNotasSeaReporteDto previa = service.obtenerVistaPrevia(rolExamenId, auth);

        assertNotNull(previa);
        assertEquals(3, previa.getTotalEstudiantes());
        var est1 = previa.getEstudiantes().stream().filter(e -> "1113004".equals(e.getCodigoEstudiante())).findFirst().orElseThrow();
        var est2 = previa.getEstudiantes().stream().filter(e -> "1108137".equals(e.getCodigoEstudiante())).findFirst().orElseThrow();
        var est3 = previa.getEstudiantes().stream().filter(e -> "1109999".equals(e.getCodigoEstudiante())).findFirst().orElseThrow();

        assertEquals(51, est1.getScore());
        assertNull(est2.getScore());
        assertNull(est3.getScore());
    }

    @Test
    @DisplayName("Debe sincronizar 2da Instancia al SEA omitiendo ausentes y estudiantes sin nota sin lanzar NPE")
    void testSincronizarNotasConSea_SegundaInstanciaConAusentesYSinNota() {
        rol.setTipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.SEGUNDA_INSTANCIA);
        when(rolExamenRepository.findById(rolExamenId)).thenReturn(Optional.of(rol));

        CalificacionOmr calEvaluado = new CalificacionOmr();
        calEvaluado.setRolExamenId(rolExamenId);
        calEvaluado.setCodigoEstudiante("5178397");
        calEvaluado.setEstudianteNombreCompleto("QUISPE MAMANI LUIS");
        calEvaluado.setNotaSobre100(new BigDecimal("74.00"));
        calEvaluado.setEstadoCalificacion("CALIFICADO");

        CalificacionOmr calAusente = new CalificacionOmr();
        calAusente.setRolExamenId(rolExamenId);
        calAusente.setCodigoEstudiante("4466316");
        calAusente.setEstudianteNombreCompleto("RODRIGUEZ ANA");
        calAusente.setNotaSobre100(BigDecimal.ZERO);
        calAusente.setEstadoCalificacion("AUSENTE");

        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId))
                .thenReturn(List.of(calEvaluado, calAusente));
        when(calificacionOmrRepository.findByRolExamenIdAndCodigoEstudiante(rolExamenId, "5178397"))
                .thenReturn(Optional.of(calEvaluado));

        StudentItemDto s1 = new StudentItemDto();
        s1.setStudentCode("5178397");
        s1.setFullName("QUISPE MAMANI LUIS");

        StudentItemDto s2 = new StudentItemDto();
        s2.setStudentCode("4466316");
        s2.setFullName("RODRIGUEZ ANA");

        StudentItemDto s3NoRindio = new StudentItemDto();
        s3NoRindio.setStudentCode("8004816");
        s3NoRindio.setFullName("FLORES PEREZ MARCO");

        when(unitepcGatewayClient.getStudentsByGroup(groupId.toString()))
                .thenReturn(List.of(s1, s2, s3NoRindio));

        ResearchSecondInstanceRegisterResponseDto resp1 = ResearchSecondInstanceRegisterResponseDto.builder()
                .syllabusCourseId(syllabusId)
                .oldCode(5178397L)
                .completed(true)
                .build();

        when(unitepcGatewayClient.registerSecondInstances(any(ResearchSecondInstanceRegisterInputDto.class)))
                .thenReturn(List.of(resp1));

        SincronizacionNotasSeaReporteDto resultado = service.sincronizarNotasConSea(rolExamenId, auth);

        assertNotNull(resultado);
        assertEquals(3, resultado.getTotalEstudiantes());
        assertEquals(1, resultado.getTotalExitosos());
        assertEquals(0, resultado.getTotalFallidos());

        ArgumentCaptor<ResearchSecondInstanceRegisterInputDto> captor = ArgumentCaptor.forClass(ResearchSecondInstanceRegisterInputDto.class);
        verify(unitepcGatewayClient).registerSecondInstances(captor.capture());
        assertEquals(1, captor.getValue().getStudents().size());
        assertEquals(5178397L, captor.getValue().getStudents().get(0).getStudentOldCode());
        assertEquals(51, captor.getValue().getStudents().get(0).getScore());

        var estSinNota = resultado.getEstudiantes().stream()
                .filter(e -> "8004816".equals(e.getCodigoEstudiante()))
                .findFirst().orElseThrow();
        assertNull(estSinNota.getScore());
        assertTrue(estSinNota.getObservacion().contains("Pendiente"));
        assertTrue(rol.getSincronizadoSea());
    }

    @Test
    @DisplayName("Aplica bonificación ponderada en Examen Final con precisión BigDecimal y tope en 100, excluyendo ausentes")
    void aplicaBonificacionPonderadaYRespetaTopeYAusentes() {
        rol.setTipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.FINAL);
        when(rolExamenRepository.findById(rolExamenId)).thenReturn(Optional.of(rol));

        CalificacionOmr calNormal = new CalificacionOmr();
        calNormal.setCodigoEstudiante("1201490");
        calNormal.setNotaSobre100(new BigDecimal("60.00"));
        calNormal.setEstadoCalificacion("APROBADO");

        CalificacionOmr calTope = new CalificacionOmr();
        calTope.setCodigoEstudiante("1201431");
        calTope.setNotaSobre100(new BigDecimal("96.00"));
        calTope.setEstadoCalificacion("APROBADO");

        CalificacionOmr calAusente = new CalificacionOmr();
        calAusente.setCodigoEstudiante("1201526");
        calAusente.setNotaSobre100(BigDecimal.ZERO);
        calAusente.setEstadoCalificacion("AUSENTE");

        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId))
                .thenReturn(List.of(calNormal, calTope, calAusente));

        when(bonificacionExamenService.obtenerMapaBonosPorRol(rol)).thenReturn(java.util.Map.of(
                "1201490", new BonificacionExamenService.BonoAcumulado(
                        new BigDecimal("7.00"), new BigDecimal("23.3333"), "Congreso (+2 pts) · Trauma (+5 pts)"),
                "1201431", new BonificacionExamenService.BonoAcumulado(
                        new BigDecimal("2.00"), new BigDecimal("6.6667"), "Congreso (+2 pts)"),
                "1201526", new BonificacionExamenService.BonoAcumulado(
                        new BigDecimal("5.00"), new BigDecimal("16.6667"), "Trauma (+5 pts)")
        ));

        SincronizacionNotasSeaReporteDto previa = service.obtenerVistaPrevia(rolExamenId, auth);

        var est1 = previa.getEstudiantes().stream().filter(e -> "1201490".equals(e.getCodigoEstudiante())).findFirst().orElseThrow();
        assertEquals(60, est1.getScoreBase());
        assertEquals(83, est1.getScore()); // 60 + 23.3333 = 83.3333 -> 83
        assertEquals(new BigDecimal("7.00"), est1.getPuntosBonificacionPonderados());

        var est2 = previa.getEstudiantes().stream().filter(e -> "1201431".equals(e.getCodigoEstudiante())).findFirst().orElseThrow();
        assertEquals(96, est2.getScoreBase());
        assertEquals(100, est2.getScore()); // tope 100

        var est3 = previa.getEstudiantes().stream().filter(e -> "1201526".equals(e.getCodigoEstudiante())).findFirst().orElseThrow();
        assertEquals(0, est3.getScore());
        assertNull(est3.getPuntosBonificacionPonderados());
    }

    @Test
    @DisplayName("Con bono: usa nota base redondeada solo cuando redondea hacia arriba y conserva decimales cuando redondea hacia abajo")
    void aplicaReglaRedondeoFavorableEnBaseConBono() {
        rol.setTipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.FINAL);
        when(rolExamenRepository.findById(rolExamenId)).thenReturn(Optional.of(rol));

        CalificacionOmr calSube = new CalificacionOmr();
        calSube.setCodigoEstudiante("1201538");
        calSube.setNotaSobre100(new BigDecimal("31.67"));
        calSube.setEstadoCalificacion("REPROBADO");

        CalificacionOmr calConserva = new CalificacionOmr();
        calConserva.setCodigoEstudiante("1201539");
        calConserva.setNotaSobre100(new BigDecimal("31.33"));
        calConserva.setEstadoCalificacion("REPROBADO");

        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId))
                .thenReturn(List.of(calSube, calConserva));

        when(bonificacionExamenService.obtenerMapaBonosPorRol(rol)).thenReturn(java.util.Map.of(
                "1201538", new BonificacionExamenService.BonoAcumulado(
                        new BigDecimal("5.00"), new BigDecimal("16.6667"), "Trauma (+5 pts)"),
                "1201539", new BonificacionExamenService.BonoAcumulado(
                        new BigDecimal("1.00"), new BigDecimal("3.3333"), "Taller (+1 pt)")
        ));

        SincronizacionNotasSeaReporteDto previa = service.obtenerVistaPrevia(rolExamenId, auth);

        var estSube = previa.getEstudiantes().stream().filter(e -> "1201538".equals(e.getCodigoEstudiante())).findFirst().orElseThrow();
        assertEquals(32, estSube.getScoreBase());
        assertEquals(49, estSube.getScore()); // max(32, 31.67) + 16.6667 = 48.6667 -> 49

        var estConserva = previa.getEstudiantes().stream().filter(e -> "1201539".equals(e.getCodigoEstudiante())).findFirst().orElseThrow();
        assertEquals(31, estConserva.getScoreBase());
        assertEquals(35, estConserva.getScore()); // max(31, 31.33) + 3.3333 = 34.6633 -> 35
    }
}
