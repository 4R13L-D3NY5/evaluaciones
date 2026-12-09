package com.xpertiflow.evaluaciones.application;

import com.xpertiflow.evaluaciones.api.dto.gateway.StudentItemDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.ConsolidacionPracticosReporteDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.ConsolidacionTeoricoItemDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.MigrarPracticosATeoricoRequestDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.MigrarPracticosATeoricoResultadoDto;
import com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import com.xpertiflow.evaluaciones.domain.enums.ModalidadExamen;
import com.xpertiflow.evaluaciones.domain.enums.TipoParcial;
import com.xpertiflow.evaluaciones.domain.repository.*;
import com.xpertiflow.evaluaciones.infrastructure.gateway.UnitepcGatewayClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ConsolidacionPracticosServiceTest {

    @Mock private RolExamenRepository rolExamenRepository;
    @Mock private CalificacionOmrRepository calificacionOmrRepository;
    @Mock private NotaDocenteRepository notaDocenteRepository;
    @Mock private IntentoExamenVirtualRepository intentoVirtualRepository;
    @Mock private SalaExamenVirtualRepository salaVirtualRepository;
    @Mock private AuditoriaEvaluacionRepository auditoriaRepository;
    @Mock private UnitepcGatewayClient unitepcGatewayClient;

    @InjectMocks
    private ConsolidacionPracticosService service;

    private Authentication adminAuth;

    @BeforeEach
    void setUp() {
        adminAuth = new TestingAuthenticationToken(
                "admin", "pass", List.of(new SimpleGrantedAuthority("ROLE_ADMINISTRADOR_SISTEMA")));
        adminAuth.setAuthenticated(true);
    }

    @Test
    void detectarYMigrarCaso1a1Exacto() {
        RolExamen teorico = rol("ROL-TA1", "CBA", "CARMED", "MED-101", "TA-01", "TEORICO", "SEA-TA1", EstadoFlujo.PROGRAMADO);
        RolExamen practico = rol("ROL-PA1", "CBA", "CARMED", "MED-101", "PA-01", "PRACTICO", "SEA-PA1", EstadoFlujo.CALIFICADO);

        when(rolExamenRepository.findBySedeCodigoAndCarreraCodigo("CBA", "CARMED"))
                .thenReturn(List.of(teorico, practico));

        when(unitepcGatewayClient.getStudentsByGroup("SEA-TA1"))
                .thenReturn(List.of(est("1001", "ALUMNO UNO"), est("1002", "ALUMNO DOS")));
        when(unitepcGatewayClient.getStudentsByGroup("SEA-PA1"))
                .thenReturn(List.of(est("1001", "ALUMNO UNO"), est("1002", "ALUMNO DOS")));

        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc("ROL-TA1")).thenReturn(List.of());
        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc("ROL-PA1"))
                .thenReturn(List.of(omr("ROL-PA1", "1001", "ALUMNO UNO", 85), omr("ROL-PA1", "1002", "ALUMNO DOS", 90)));

        ConsolidacionPracticosReporteDto rep = service.detectar("CBA", "CARMED", "FINAL", adminAuth);

        assertEquals(1, rep.getTotalTeoricosAnalizados());
        assertEquals(1, rep.getTotalExactos1a1());
        ConsolidacionTeoricoItemDto item = rep.getItems().get(0);
        assertEquals("EXACTO_1_A_1", item.getCasoConsolidacion());
        assertEquals(2, item.getTotalCubiertos());
        assertEquals(0, item.getTotalFaltantes());
        assertEquals(0, item.getTotalSobrantes());

        when(rolExamenRepository.findById("ROL-TA1")).thenReturn(Optional.of(teorico));
        when(rolExamenRepository.findAllById(List.of("ROL-PA1"))).thenReturn(List.of(practico));
        when(calificacionOmrRepository.findByRolExamenIdAndCodigoEstudiante(eq("ROL-TA1"), any())).thenReturn(Optional.empty());

        MigrarPracticosATeoricoRequestDto req = new MigrarPracticosATeoricoRequestDto();
        req.setRolTeoricoId("ROL-TA1");
        req.setRolPracticoIds(List.of("ROL-PA1"));

        MigrarPracticosATeoricoResultadoDto res = service.migrar(req, adminAuth, "127.0.0.1");
        assertEquals(2, res.getMigrados());
        assertEquals(EstadoFlujo.CALIFICADO, teorico.getEstadoFlujo());
        verify(calificacionOmrRepository, times(2)).save(any(CalificacionOmr.class));
    }

    @Test
    void detectarCasoNa1LocalizandoFaltantesYSobrantesEnMismaSede() {
        RolExamen ta1 = rol("ROL-TA1", "CBA", "CARMED", "MED-200", "TA-01", "TEORICO", "SEA-TA1", EstadoFlujo.PROGRAMADO);
        RolExamen ta2 = rol("ROL-TA2", "CBA", "CARMED", "MED-200", "TA-02", "TEORICO", "SEA-TA2", EstadoFlujo.PROGRAMADO);
        RolExamen pa1 = rol("ROL-PA1", "CBA", "CARMED", "MED-200", "PA-01", "PRACTICO", "SEA-PA1", EstadoFlujo.CALIFICADO);
        RolExamen pa2 = rol("ROL-PA2", "CBA", "CARMED", "MED-200", "PA-02", "PRACTICO", "SEA-PA2", EstadoFlujo.CALIFICADO);
        RolExamen pa4 = rol("ROL-PA4", "CBA", "CARMED", "MED-200", "PA-04", "PRACTICO", "SEA-PA4", EstadoFlujo.CALIFICADO);

        when(rolExamenRepository.findBySedeCodigoAndCarreraCodigo("CBA", "CARMED"))
                .thenReturn(List.of(ta1, ta2, pa1, pa2, pa4));

        // TA-01 tiene 2001, 2002 y 2003 (2003 rindió en PA-04!)
        when(unitepcGatewayClient.getStudentsByGroup("SEA-TA1"))
                .thenReturn(List.of(est("2001", "UNO"), est("2002", "DOS"), est("2003", "TRES")));
        // TA-02 tiene 2004 (pero 2004 rindió por error en PA-02!)
        when(unitepcGatewayClient.getStudentsByGroup("SEA-TA2"))
                .thenReturn(List.of(est("2004", "CUATRO")));
        when(unitepcGatewayClient.getStudentsByGroup("SEA-PA1")).thenReturn(List.of(est("2001", "UNO")));
        when(unitepcGatewayClient.getStudentsByGroup("SEA-PA2")).thenReturn(List.of(est("2002", "DOS")));
        when(unitepcGatewayClient.getStudentsByGroup("SEA-PA4")).thenReturn(List.of(est("2004", "CUATRO")));

        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc("ROL-TA1")).thenReturn(List.of());
        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc("ROL-TA2")).thenReturn(List.of());
        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc("ROL-PA1"))
                .thenReturn(List.of(omr("ROL-PA1", "2001", "UNO", 70)));
        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc("ROL-PA2"))
                .thenReturn(List.of(omr("ROL-PA2", "2002", "DOS", 80), omr("ROL-PA2", "2004", "CUATRO", 65)));
        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc("ROL-PA4"))
                .thenReturn(List.of(omr("ROL-PA4", "2003", "TRES", 75)));

        ConsolidacionPracticosReporteDto rep = service.detectar("CBA", "CARMED", "FINAL", adminAuth);

        ConsolidacionTeoricoItemDto itemTa1 = rep.getItems().stream()
                .filter(i -> "TA-01".equals(i.getGrupoTeorico()))
                .findFirst()
                .orElseThrow();

        assertEquals("CON_FALTANTES_O_SOBRANTES", itemTa1.getCasoConsolidacion());
        assertEquals(2, itemTa1.getTotalCubiertos());
        assertEquals(1, itemTa1.getTotalFaltantes());
        assertEquals(1, itemTa1.getTotalSobrantes());

        var faltante2003 = itemTa1.getDetallesEstudiantes().stream()
                .filter(d -> "2003".equals(d.getCodigoEstudiante()) && "FALTANTE".equals(d.getEstadoCruce()))
                .findFirst()
                .orElseThrow();
        assertEquals("PA-04", faltante2003.getGrupoOrigen());
        assertTrue(faltante2003.isTieneNotaDisponible());

        var sobrante2004 = itemTa1.getDetallesEstudiantes().stream()
                .filter(d -> "2004".equals(d.getCodigoEstudiante()) && "SOBRANTE".equals(d.getEstadoCruce()))
                .findFirst()
                .orElseThrow();
        assertEquals("TA-02", sobrante2004.getGrupoDestinoSugerido());
    }

    private RolExamen rol(String id, String sede, String carrera, String mat, String grupo,
                          String tipoClase, String seaGroupId, EstadoFlujo estado) {
        RolExamen r = new RolExamen();
        r.setId(id);
        r.setSedeCodigo(sede);
        r.setCarreraCodigo(carrera);
        r.setCarreraNombre("MEDICINA");
        r.setMateriaCodigo(mat);
        r.setMateriaNombre("ANATOMIA");
        r.setGrupo(grupo);
        r.setTipoClase(tipoClase);
        r.setSeaGroupId(seaGroupId);
        r.setTipoParcial(TipoParcial.FINAL);
        r.setModalidad(ModalidadExamen.PRESENCIAL_CARTILLA);
        r.setEstadoFlujo(estado);
        return r;
    }

    private StudentItemDto est(String code, String name) {
        StudentItemDto dto = new StudentItemDto();
        dto.setStudentCode(code);
        dto.setFullName(name);
        return dto;
    }

    private CalificacionOmr omr(String rolId, String code, String name, int n100) {
        CalificacionOmr c = new CalificacionOmr();
        c.setRolExamenId(rolId);
        c.setCodigoEstudiante(code);
        c.setEstudianteNombreCompleto(name);
        c.setNotaSobre100(BigDecimal.valueOf(n100));
        c.setNotaSobre60(BigDecimal.valueOf(n100 * 0.6));
        return c;
    }
}
