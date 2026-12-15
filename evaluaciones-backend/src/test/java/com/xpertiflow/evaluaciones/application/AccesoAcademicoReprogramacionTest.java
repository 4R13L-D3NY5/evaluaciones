package com.xpertiflow.evaluaciones.application;

import com.xpertiflow.evaluaciones.domain.entity.AlcanceCampus;
import com.xpertiflow.evaluaciones.domain.entity.AlcanceSede;
import com.xpertiflow.evaluaciones.domain.entity.AsignacionAcademica;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.entity.UsuarioSistema;
import com.xpertiflow.evaluaciones.domain.repository.ConfiguracionEvaluacionesRepository;
import com.xpertiflow.evaluaciones.domain.repository.RolExamenRepository;
import com.xpertiflow.evaluaciones.domain.repository.UsuarioSistemaRepository;
import com.xpertiflow.evaluaciones.infrastructure.gateway.UnitepcGatewayClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AccesoAcademicoReprogramacionTest {

    @Mock
    private UsuarioSistemaRepository usuarioRepository;
    @Mock
    private RolExamenRepository rolExamenRepository;
    @Mock
    private UnitepcGatewayClient unitepcGatewayClient;
    @Mock
    private ConfiguracionEvaluacionesRepository configuracionRepository;

    private AccesoAcademicoService service;

    @BeforeEach
    void setUp() {
        service = new AccesoAcademicoService(usuarioRepository, rolExamenRepository, unitepcGatewayClient, configuracionRepository);
    }

    @Test
    void directorPuedeProgramarReprogramacionEnSuSedeYCarreraPeroNoEnOtra() {
        Authentication authDir = new UsernamePasswordAuthenticationToken(
                "dir.sis", "n/a", List.of(new SimpleGrantedAuthority("ROLE_DIRECTOR_CARRERA")));

        UsuarioSistema director = new UsuarioSistema();
        director.setUsuario("dir.sis");
        director.setActivo(true);
        director.setRolCodigo("DIRECTOR_CARRERA");
        AsignacionAcademica asig = new AsignacionAcademica();
        asig.setSedeCodigo("CBA");
        asig.setCarreraCodigo("CARSIS");
        director.setAsignaciones(Set.of(asig));

        RolExamen rolPropio = RolExamen.builder().id("ROL-SIS").sedeCodigo("CBA").carreraCodigo("CARSIS").build();
        RolExamen rolOtraCarrera = RolExamen.builder().id("ROL-MED").sedeCodigo("CBA").carreraCodigo("CARMED").build();

        when(usuarioRepository.findByUsuarioIgnoreCase("dir.sis")).thenReturn(Optional.of(director));
        when(rolExamenRepository.findById("ROL-SIS")).thenReturn(Optional.of(rolPropio));
        when(rolExamenRepository.findById("ROL-MED")).thenReturn(Optional.of(rolOtraCarrera));

        assertTrue(service.puedeProgramarReprogramacion("ROL-SIS", authDir));
        assertFalse(service.puedeProgramarReprogramacion("ROL-MED", authDir));
    }

    @Test
    void docenteNoPuedeProgramarReprogramacion() {
        Authentication authDoc = new UsernamePasswordAuthenticationToken(
                "docente1", "n/a", List.of(new SimpleGrantedAuthority("ROLE_DOCENTE")));
        assertFalse(service.puedeProgramarReprogramacion("ROL-SIS", authDoc));
    }

    @Test
    void fallbackCampusRetornaCampusHabilitadosDeLaSedeCuandoGatewayFalla() {
        Authentication authPersonal = new UsernamePasswordAuthenticationToken(
                "12680313", "n/a", List.of(new SimpleGrantedAuthority("ROLE_PERSONAL_EVALUACIONES")));

        UsuarioSistema personal = new UsuarioSistema();
        personal.setUsuario("12680313");
        personal.setActivo(true);
        personal.setRolCodigo("PERSONAL_EVALUACIONES");

        AlcanceSede sedeCba = new AlcanceSede();
        sedeCba.setCodigo("CBA");
        personal.setSedes(Set.of(sedeCba));

        AlcanceCampus jpii = new AlcanceCampus();
        jpii.setSedeCodigo("CBA");
        jpii.setCampusId("campus-jpii");
        jpii.setCampusNombre("JUAN PABLO II");
        jpii.setHabilitado(true);

        AlcanceCampus deshabilitado = new AlcanceCampus();
        deshabilitado.setSedeCodigo("CBA");
        deshabilitado.setCampusId("campus-old");
        deshabilitado.setCampusNombre("DESHABILITADO");
        deshabilitado.setHabilitado(false);

        AlcanceCampus otraSede = new AlcanceCampus();
        otraSede.setSedeCodigo("LPZ");
        otraSede.setCampusId("campus-lpz");
        otraSede.setCampusNombre("MIRAFLORES");
        otraSede.setHabilitado(true);

        personal.setCampuses(Set.of(jpii, deshabilitado, otraSede));

        when(usuarioRepository.findByUsuarioIgnoreCase("12680313")).thenReturn(Optional.of(personal));

        var resultado = service.obtenerCampusAsignadosFallback("CBA", "branch-cba", authPersonal);

        org.junit.jupiter.api.Assertions.assertEquals(1, resultado.size());
        org.junit.jupiter.api.Assertions.assertEquals("campus-jpii", resultado.get(0).getCampusId());
        org.junit.jupiter.api.Assertions.assertEquals("JUAN PABLO II", resultado.get(0).getName());
        org.junit.jupiter.api.Assertions.assertEquals("branch-cba", resultado.get(0).getBranchOfficeId());
    }
}
