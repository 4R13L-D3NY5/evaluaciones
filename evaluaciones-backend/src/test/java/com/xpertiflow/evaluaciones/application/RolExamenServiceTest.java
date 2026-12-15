package com.xpertiflow.evaluaciones.application;

import com.xpertiflow.evaluaciones.api.mapper.RolExamenMapper;
import com.xpertiflow.evaluaciones.api.dto.RolExamenRequestDto;
import com.xpertiflow.evaluaciones.api.dto.RestablecerRolRequestDto;
import com.xpertiflow.evaluaciones.api.dto.RestaurarRolRequestDto;
import com.xpertiflow.evaluaciones.api.dto.TransicionEstadoRequestDto;
import com.xpertiflow.evaluaciones.api.dto.gateway.GroupItemDto;
import com.xpertiflow.evaluaciones.domain.entity.AuditoriaEvaluacion;
import com.xpertiflow.evaluaciones.domain.repository.DocumentoExamenSinCartillaRepository;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import com.xpertiflow.evaluaciones.domain.enums.ModalidadExamen;
import com.xpertiflow.evaluaciones.domain.repository.AuditoriaEvaluacionRepository;
import com.xpertiflow.evaluaciones.domain.repository.BancoPreguntasRepository;
import com.xpertiflow.evaluaciones.domain.repository.RolExamenRepository;
import com.xpertiflow.evaluaciones.domain.repository.VerificacionExamenRepository;
import com.xpertiflow.evaluaciones.domain.repository.HistorialVerificacionRepository;
import com.xpertiflow.evaluaciones.domain.repository.ExamenVarianteRepository;
import com.xpertiflow.evaluaciones.domain.repository.CalificacionOmrRepository;
import com.xpertiflow.evaluaciones.domain.repository.MapeoEstudianteVarianteRepository;
import com.xpertiflow.evaluaciones.domain.repository.ReprogramacionProgramadaRepository;
import com.xpertiflow.evaluaciones.domain.repository.SalaExamenVirtualRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.xpertiflow.evaluaciones.infrastructure.gateway.UnitepcGatewayClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import com.xpertiflow.evaluaciones.api.dto.ReprogramarRangoRequestDto;
import com.xpertiflow.evaluaciones.api.dto.ReprogramarRangoResponseDto;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.core.Authentication;

import java.util.Optional;
import java.util.List;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RolExamenServiceTest {

    @Mock
    private RolExamenRepository rolExamenRepository;
    @Mock
    private AuditoriaEvaluacionRepository auditoriaRepository;
    @Mock
    private BancoPreguntasRepository bancoPreguntasRepository;
    @Mock
    private DocumentoExamenSinCartillaRepository documentoSinCartillaRepository;
    @Mock
    private VerificacionExamenRepository verificacionExamenRepository;
    @Mock
    private HistorialVerificacionRepository historialVerificacionRepository;
    @Mock
    private RolExamenMapper mapper;
    @Mock
    private UnitepcGatewayClient unitepcGatewayClient;
    @Mock
    private AccesoAcademicoService accesoAcademicoService;
    @Mock
    private VerificacionPoliticaService verificacionPoliticaService;
    @Mock
    private PoliticaTiempoEvaluacionesService politicaTiempoEvaluacionesService;
    @Mock
    private SalaExamenVirtualRepository salaVirtualRepository;
    @Mock
    private ExamenVarianteRepository varianteRepository;
    @Mock
    private MapeoEstudianteVarianteRepository mapeoRepository;
    @Mock
    private CalificacionOmrRepository calificacionOmrRepository;
    @Mock
    private ReprogramacionProgramadaRepository reprogramacionProgramadaRepository;
    @Mock
    private ConfiguracionEvaluacionesService configuracionEvaluacionesService;
    @Mock
    private ObjectMapper objectMapper;

    private RolExamenService service;

    @BeforeEach
    void setUp() {
        service = new RolExamenService(rolExamenRepository, auditoriaRepository, bancoPreguntasRepository, documentoSinCartillaRepository, verificacionExamenRepository, historialVerificacionRepository, mapper, unitepcGatewayClient, accesoAcademicoService, verificacionPoliticaService, politicaTiempoEvaluacionesService, salaVirtualRepository, varianteRepository, mapeoRepository, calificacionOmrRepository, reprogramacionProgramadaRepository, configuracionEvaluacionesService, objectMapper);
    }

    @Test
    void validarPorBancoActualizaElRolYRegistraAuditoria() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-001")
                .docenteNombre("Docente Oficial")
                .estadoFlujo(EstadoFlujo.PROGRAMADO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));
        when(rolExamenRepository.save(rol)).thenReturn(rol);

        RolExamen resultado = service.validarPorBanco(rol.getId(), "hash-oficial", "Docente Oficial");

        assertThat(resultado.getEstadoFlujo()).isEqualTo(EstadoFlujo.VALIDADO);
        assertThat(resultado.getHashEncriptacion()).isEqualTo("hash-oficial");
        assertThat(resultado.getFechaValidacion()).isNotNull();

        ArgumentCaptor<AuditoriaEvaluacion> auditoria = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(auditoria.capture());
        assertThat(auditoria.getValue().getRolExamen()).isSameAs(rol);
        assertThat(auditoria.getValue().getEtapaOrigen()).isEqualTo("PROGRAMADO");
        assertThat(auditoria.getValue().getEtapaDestino()).isEqualTo("VALIDADO");
        assertThat(auditoria.getValue().getAccion()).isEqualTo("VALIDACION_BANCO_PREGUNTAS");
        assertThat(auditoria.getValue().getUsuario()).isEqualTo("Docente Oficial");
    }

    @Test
    void validarPorBancoRechazaUnRolQueYaAvanzoEnElFlujo() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-002")
                .estadoFlujo(EstadoFlujo.GENERADO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        assertThatThrownBy(() -> service.validarPorBanco(rol.getId(), "hash", "Docente"))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("GENERADO");

        verify(rolExamenRepository, never()).save(rol);
        verify(auditoriaRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void restablecerAValidadoRegresaUnEstadoPosteriorYRegistraMotivo() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-003")
                .estadoFlujo(EstadoFlujo.GENERADO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));
        when(rolExamenRepository.save(rol)).thenReturn(rol);
        when(mapper.toResponseDto(rol)).thenReturn(new com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto());
        when(mapper.toResponseDto(rol)).thenReturn(new com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto());

        service.restablecerAValidado(rol.getId(), RestablecerRolRequestDto.builder()
                .motivo("Corrección de la parametrización del banco")
                .usuario("Administrador QA")
                .ipOrigen("10.0.0.5")
                .build());

        assertThat(rol.getEstadoFlujo()).isEqualTo(EstadoFlujo.VALIDADO);
        ArgumentCaptor<AuditoriaEvaluacion> auditoria = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(auditoria.capture());
        assertThat(auditoria.getValue().getEtapaOrigen()).isEqualTo("GENERADO");
        assertThat(auditoria.getValue().getEtapaDestino()).isEqualTo("VALIDADO");
        assertThat(auditoria.getValue().getAccion()).isEqualTo("RESTABLECIMIENTO_A_VALIDADO");
        assertThat(auditoria.getValue().getDetallesJson()).contains("Corrección de la parametrización del banco");
    }

    @Test
    void restablecerAValidadoRechazaEstadosNoPosteriores() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-004")
                .estadoFlujo(EstadoFlujo.VALIDADO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        assertThatThrownBy(() -> service.restablecerAValidado(rol.getId(), RestablecerRolRequestDto.builder()
                .motivo("No debe ejecutarse")
                .build()))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("posterior a VALIDADO");

        verify(rolExamenRepository, never()).save(rol);
        verify(auditoriaRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void restablecerAValidadoExigeMotivo() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-005")
                .estadoFlujo(EstadoFlujo.IMPRESO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        assertThatThrownBy(() -> service.restablecerAValidado(rol.getId(), RestablecerRolRequestDto.builder()
                .motivo("  ")
                .build()))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("motivo");

        verify(rolExamenRepository, never()).save(rol);
        verify(auditoriaRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void restaurarEstadoPrevioRecuperaEstadoOrigenDeAuditoria() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-RESTORE-001")
                .estadoFlujo(EstadoFlujo.VALIDADO)
                .variantesGeneradasCount(4)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));
        when(rolExamenRepository.save(rol)).thenReturn(rol);
        when(mapper.toResponseDto(rol)).thenReturn(new com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto());

        AuditoriaEvaluacion aud = AuditoriaEvaluacion.builder()
                .id(999L)
                .rolExamen(rol)
                .accion("RESTABLECIMIENTO_A_VALIDADO")
                .etapaOrigen("ENTREGADO")
                .etapaDestino("VALIDADO")
                .detallesJson("{\"motivo\":\"error docente\"}")
                .build();
        when(auditoriaRepository.findFirstByRolExamenIdAndAccionOrderByFechaEventoDesc(rol.getId(), "RESTABLECIMIENTO_A_VALIDADO"))
                .thenReturn(Optional.of(aud));

        service.restaurarEstadoPrevio(rol.getId(), RestaurarRolRequestDto.builder()
                .motivo("Deshacer restablecimiento por error")
                .usuario("Admin")
                .build());

        assertThat(rol.getEstadoFlujo()).isEqualTo(EstadoFlujo.ENTREGADO);
        ArgumentCaptor<AuditoriaEvaluacion> auditoria = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(auditoria.capture());
        assertThat(auditoria.getValue().getEtapaOrigen()).isEqualTo("VALIDADO");
        assertThat(auditoria.getValue().getEtapaDestino()).isEqualTo("ENTREGADO");
        assertThat(auditoria.getValue().getAccion()).isEqualTo("RESTAURACION_ESTADO_PREVIO");
        assertThat(auditoria.getValue().getDetallesJson()).contains("Deshacer restablecimiento por error");
    }

    @Test
    void restaurarEstadoPrevioRechazaSiNoEstaEnValidado() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-RESTORE-002")
                .estadoFlujo(EstadoFlujo.ENTREGADO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        assertThatThrownBy(() -> service.restaurarEstadoPrevio(rol.getId(), RestaurarRolRequestDto.builder()
                .motivo("No debe ejecutarse")
                .build()))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("actualmente en VALIDADO");

        verify(rolExamenRepository, never()).save(rol);
    }

    @Test
    void noPermiteImprimirSinCartillaSiNoTieneDocumentoCargado() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-SIN-CARTILLA-001")
                .modalidad(ModalidadExamen.PRESENCIAL_SIN_CARTILLA)
                .estadoFlujo(EstadoFlujo.VALIDADO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));
        when(documentoSinCartillaRepository.findByRolExamenId(rol.getId())).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.transicionarEstado(rol.getId(), TransicionEstadoRequestDto.builder()
                .nuevoEstado(EstadoFlujo.IMPRESO)
                .usuario("ADMIN_EVALUACIONES")
                .build()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Primero cargue el archivo del examen sin cartilla");

        assertThat(rol.getEstadoFlujo()).isEqualTo(EstadoFlujo.VALIDADO);
        verify(rolExamenRepository, never()).save(rol);
        verify(auditoriaRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void eliminarDocumentoSinCartillaRegresaElRolValidadoAProgramado() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-SIN-CARTILLA-ELIMINAR")
                .estadoFlujo(EstadoFlujo.VALIDADO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));
        when(rolExamenRepository.save(rol)).thenReturn(rol);

        RolExamen resultado = service.revertirPorEliminacionDocumentoSinCartilla(
                rol.getId(), "DOCENTE-TEST");

        assertThat(resultado.getEstadoFlujo()).isEqualTo(EstadoFlujo.PROGRAMADO);
        assertThat(resultado.getHashEncriptacion()).isNull();
        assertThat(resultado.getFechaValidacion()).isNull();
        ArgumentCaptor<AuditoriaEvaluacion> auditoria = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(auditoria.capture());
        assertThat(auditoria.getValue().getAccion()).isEqualTo("ELIMINACION_EXAMEN_SIN_CARTILLA");
        assertThat(auditoria.getValue().getUsuario()).isEqualTo("DOCENTE-TEST");
    }

    @Test
    void eliminarDocumentoSinCartillaRechazaUnRolGenerado() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-SIN-CARTILLA-GENERADO")
                .estadoFlujo(EstadoFlujo.GENERADO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        assertThatThrownBy(() -> service.revertirPorEliminacionDocumentoSinCartilla(
                rol.getId(), "DOCENTE-TEST"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("antes de GENERADO");

        verify(rolExamenRepository, never()).save(rol);
        verify(auditoriaRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void eliminarProgramadosEliminaTodosLosRolesSolicitados() {
        RolExamen primero = RolExamen.builder()
                .id("ROL-PROGRAMADO-001")
                .estadoFlujo(EstadoFlujo.PROGRAMADO)
                .build();
        RolExamen segundo = RolExamen.builder()
                .id("ROL-PROGRAMADO-002")
                .estadoFlujo(EstadoFlujo.PROGRAMADO)
                .build();
        when(rolExamenRepository.findById(primero.getId())).thenReturn(Optional.of(primero));
        when(rolExamenRepository.findById(segundo.getId())).thenReturn(Optional.of(segundo));

        service.eliminarProgramados(List.of(primero.getId(), segundo.getId()));

        verify(rolExamenRepository).delete(primero);
        verify(rolExamenRepository).delete(segundo);
    }

    @Test
    void eliminarProgramadosRechazaRolesQueYaAvanzaron() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-VALIDADO-001")
                .estadoFlujo(EstadoFlujo.VALIDADO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        assertThatThrownBy(() -> service.eliminarProgramados(List.of(rol.getId())))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("PROGRAMADO");

        verify(rolExamenRepository, never()).delete(rol);
    }

    @Test
    void alDevolverUnaCartillaPasaAutomaticamenteAPendienteDeCalificacion() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-CARTILLA-001")
                .modalidad(ModalidadExamen.PRESENCIAL_CARTILLA)
                .estadoFlujo(EstadoFlujo.ENTREGADO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));
        when(rolExamenRepository.save(rol)).thenReturn(rol);
        when(mapper.toResponseDto(rol)).thenReturn(new com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto());
        when(mapper.toResponseDto(rol)).thenReturn(new com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto());

        service.transicionarEstado(rol.getId(), TransicionEstadoRequestDto.builder()
                .nuevoEstado(EstadoFlujo.DEVUELTO)
                .usuario("PERSONAL_EVALUACIONES")
                .ipOrigen("10.0.0.10")
                .build());

        assertThat(rol.getEstadoFlujo()).isEqualTo(EstadoFlujo.PENDIENTE_NOTAS);
        verify(politicaTiempoEvaluacionesService).exigirDevolucionHabilitada(org.mockito.ArgumentMatchers.eq(rol), org.mockito.ArgumentMatchers.any());
        verify(rolExamenRepository, org.mockito.Mockito.times(2)).save(rol);
        ArgumentCaptor<AuditoriaEvaluacion> auditorias = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository, org.mockito.Mockito.times(2)).save(auditorias.capture());
        assertThat(auditorias.getAllValues().get(0).getEtapaOrigen()).isEqualTo("ENTREGADO");
        assertThat(auditorias.getAllValues().get(0).getEtapaDestino()).isEqualTo("DEVUELTO");
        assertThat(auditorias.getAllValues().get(1).getEtapaOrigen()).isEqualTo("DEVUELTO");
        assertThat(auditorias.getAllValues().get(1).getEtapaDestino()).isEqualTo("PENDIENTE_NOTAS");
    }

    @Test
    void permiteTransicionarSinCartillaACalificadoDesdeImpreso() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-SIN-CARTILLA-001")
                .modalidad(ModalidadExamen.PRESENCIAL_SIN_CARTILLA)
                .estadoFlujo(EstadoFlujo.IMPRESO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));
        when(rolExamenRepository.save(rol)).thenReturn(rol);
        when(mapper.toResponseDto(rol)).thenReturn(new com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto());
        when(mapper.toResponseDto(rol)).thenReturn(new com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto());

        service.transicionarEstado(rol.getId(), TransicionEstadoRequestDto.builder()
                .nuevoEstado(EstadoFlujo.CALIFICADO)
                .usuario("DOCENTE")
                .motivo("Carga completa de notas por docente")
                .build());

        assertThat(rol.getEstadoFlujo()).isEqualTo(EstadoFlujo.CALIFICADO);
    }

    @Test
    void noPermiteEntregarUnaCartillaSinConfirmarMarcasYLista() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-CARTILLA-ENTREGA-001")
                .modalidad(ModalidadExamen.PRESENCIAL_CARTILLA)
                .estadoFlujo(EstadoFlujo.IMPRESO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));
        when(auditoriaRepository.findFirstByRolExamenIdAndAccionOrderByFechaEventoDesc(
                rol.getId(), "IMPRESION_MARCAS_OMR")).thenReturn(Optional.empty());
        when(auditoriaRepository.findFirstByRolExamenIdAndAccionOrderByFechaEventoDesc(
                rol.getId(), "IMPRESION_LISTA_ESTUDIANTES")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.transicionarEstado(rol.getId(), TransicionEstadoRequestDto.builder()
                .nuevoEstado(EstadoFlujo.ENTREGADO)
                .usuario("PERSONAL_EVALUACIONES")
                .build()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("marcas OMR y lista de estudiantes");

        verify(rolExamenRepository, never()).save(rol);
        verify(auditoriaRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void permiteEntregarUnaCartillaCuandoMarcasYListaEstanConfirmadas() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-TEST-CARTILLA-ENTREGA-002")
                .modalidad(ModalidadExamen.PRESENCIAL_CARTILLA)
                .estadoFlujo(EstadoFlujo.IMPRESO)
                .build();
        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));
        when(rolExamenRepository.save(rol)).thenReturn(rol);
        when(mapper.toResponseDto(rol)).thenReturn(new com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto());
        when(mapper.toResponseDto(rol)).thenReturn(new com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto());
        when(auditoriaRepository.findFirstByRolExamenIdAndAccionOrderByFechaEventoDesc(
                rol.getId(), "IMPRESION_MARCAS_OMR")).thenReturn(Optional.of(new AuditoriaEvaluacion()));
        when(auditoriaRepository.findFirstByRolExamenIdAndAccionOrderByFechaEventoDesc(
                rol.getId(), "IMPRESION_LISTA_ESTUDIANTES")).thenReturn(Optional.of(new AuditoriaEvaluacion()));

        service.transicionarEstado(rol.getId(), TransicionEstadoRequestDto.builder()
                .nuevoEstado(EstadoFlujo.ENTREGADO)
                .usuario("PERSONAL_EVALUACIONES")
                .build());

        assertThat(rol.getEstadoFlujo()).isEqualTo(EstadoFlujo.ENTREGADO);
        verify(rolExamenRepository).save(rol);
        verify(auditoriaRepository).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void importacionActualizaLaProgramacionExistenteSiEstaProgramada() {
        RolExamenRequestDto solicitud = RolExamenRequestDto.builder()
                .id("ROL-GROUP-1-1P-2026-09-03")
                .seaGroupId("GROUP-1")
                .seaSyllabusCourseId("COURSE-1")
                .sedeCodigo("CBA")
                .sedeNombre("COCHABAMBA")
                .carreraCodigo("SIS")
                .carreraNombre("SISTEMAS")
                .materiaCodigo("SIS-413")
                .materiaNombre("TELECOMUNICACIONES")
                .semestre(1)
                .grupo("TA-01")
                .tipoClase("TA")
                .tipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.PRIMER_PARCIAL)
                .modalidad(ModalidadExamen.PRESENCIAL_CARTILLA)
                .fecha(LocalDate.of(2026, 9, 3))
                .importacion(true)
                .build();
        RolExamen previsualizacion = RolExamen.builder()
                .seaGroupId("GROUP-1")
                .seaSyllabusCourseId("COURSE-1")
                .grupo("TA-01")
                .build();
        GroupItemDto grupoOficial = new GroupItemDto();
        grupoOficial.setGroupId("GROUP-1");
        grupoOficial.setCode("TA-01");
        grupoOficial.setSyllabusCourseId("COURSE-1");
        grupoOficial.setTeacherName("DOCENTE OFICIAL");

        when(mapper.toEntity(solicitud)).thenReturn(previsualizacion);
        when(unitepcGatewayClient.getGroups("2-2026", null, null, null))
                .thenReturn(List.of(grupoOficial));
        RolExamen existente = RolExamen.builder()
                .id("ROL-EXISTENTE")
                .version(1)
                .estadoFlujo(EstadoFlujo.PROGRAMADO)
                .build();
        when(rolExamenRepository.findTopBySeaGroupIdAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
                "GROUP-1", solicitud.getTipoParcial(), EstadoFlujo.SUSPENDIDO))
                .thenReturn(Optional.of(existente));
        when(rolExamenRepository.findById("ROL-EXISTENTE")).thenReturn(Optional.of(existente));
        when(rolExamenRepository.save(existente)).thenReturn(existente);
        when(mapper.toResponseDto(existente)).thenReturn(null);

        service.crear(solicitud);

        verify(rolExamenRepository).findTopBySeaGroupIdAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
                "GROUP-1", solicitud.getTipoParcial(), EstadoFlujo.SUSPENDIDO);
        verify(rolExamenRepository).findById("ROL-EXISTENTE");
        verify(rolExamenRepository).save(existente);
        verify(rolExamenRepository, never()).existsById(org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void importacionRechazaUnaProgramacionQueYaAvanzoEnElFlujo() {
        RolExamenRequestDto solicitud = RolExamenRequestDto.builder()
                .id("ROL-GROUP-1-1P-2026-09-03")
                .seaGroupId("GROUP-1")
                .materiaCodigo("SIS-413")
                .grupo("TA-01")
                .tipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.PRIMER_PARCIAL)
                .fecha(LocalDate.of(2026, 9, 3))
                .importacion(true)
                .build();
        RolExamen previsualizacion = RolExamen.builder()
                .seaGroupId("GROUP-1")
                .seaSyllabusCourseId("COURSE-1")
                .grupo("TA-01")
                .materiaCodigo("SIS-413")
                .build();
        RolExamen existente = RolExamen.builder()
                .id("ROL-EXISTENTE")
                .estadoFlujo(EstadoFlujo.GENERADO)
                .build();
        when(mapper.toEntity(solicitud)).thenReturn(previsualizacion);
        GroupItemDto grupoOficial = new GroupItemDto();
        grupoOficial.setGroupId("GROUP-1");
        grupoOficial.setCode("TA-01");
        grupoOficial.setSyllabusCourseId("COURSE-1");
        grupoOficial.setTeacherName("DOCENTE OFICIAL");
        when(unitepcGatewayClient.getGroups("2-2026", null, null, null)).thenReturn(List.of(grupoOficial));
        when(rolExamenRepository.findTopBySeaGroupIdAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
                "GROUP-1", solicitud.getTipoParcial(), EstadoFlujo.SUSPENDIDO))
                .thenReturn(Optional.of(existente));

        assertThatThrownBy(() -> service.crear(solicitud))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("estado GENERADO")
                .hasMessageContaining("no puede modificar");

        verify(rolExamenRepository, never()).save(org.mockito.ArgumentMatchers.any(RolExamen.class));
        verify(rolExamenRepository, never()).existsById(org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void usaElDocenteOficialCuandoElRolTieneUnGroupIdAntiguo() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-SIS-413-1P")
                .materiaCodigo("SIS-413")
                .grupo("TA-01")
                .seaSyllabusCourseId("COURSE-TELECOM")
                .seaGroupId("GROUP-ANTIGUO")
                .docenteNombre("Docente SEA (CI 6452339)")
                .docenteCi("6452339")
                .build();
        RolExamen rolRelacionado = RolExamen.builder()
                .id("ROL-SIS-413-2P")
                .materiaCodigo("SIS-413")
                .grupo("TA-01")
                .seaGroupId("GROUP-ARIEL")
                .build();

        GroupItemDto grupoAriel = new GroupItemDto();
        grupoAriel.setGroupId("GROUP-ARIEL");
        grupoAriel.setCode("TA-01");
        grupoAriel.setSyllabusCourseId("COURSE-TELECOM");
        grupoAriel.setTeacherFullName("ARIEL DENYS CAMARA ARZE");
        GroupItemDto grupoDeOtraAsignatura = new GroupItemDto();
        grupoDeOtraAsignatura.setGroupId("GROUP-OTRA-ASIGNATURA");
        grupoDeOtraAsignatura.setCode("TA-01");
        grupoDeOtraAsignatura.setSyllabusCourseId("COURSE-OTRA");
        grupoDeOtraAsignatura.setTeacherFullName("DANIEL CAMACHO PASTOR");

        when(unitepcGatewayClient.getGroups("2-2026", null, null, null))
                .thenReturn(List.of(grupoDeOtraAsignatura, grupoAriel));
        when(rolExamenRepository.findByMateriaCodigoAndGrupo("SIS-413", "TA-01"))
                .thenReturn(List.of(rol, rolRelacionado));

        assertThat(service.resolverNombreDocenteOficial(rol))
                .isEqualTo("ARIEL DENYS CAMARA ARZE");
    }

    @Test
    void actualizarPermiteAAdministradorEditarRolEnEstadoAvanzado() {
        Authentication authAdmin = org.mockito.Mockito.mock(Authentication.class);
        when(politicaTiempoEvaluacionesService.esAdministrador(authAdmin)).thenReturn(true);

        RolExamen rol = RolExamen.builder()
                .id("ROL-IMPRESO-001")
                .estadoFlujo(EstadoFlujo.IMPRESO)
                .fecha(LocalDate.of(2026, 9, 14))
                .materiaCodigo("MED-101")
                .grupo("G-01")
                .build();

        RolExamenRequestDto dto = RolExamenRequestDto.builder()
                .id("ROL-IMPRESO-001")
                .fecha(LocalDate.of(2026, 9, 28))
                .materiaCodigo("MED-101")
                .grupo("G-01")
                .build();

        com.xpertiflow.evaluaciones.api.dto.gateway.GroupItemDto grupo = new com.xpertiflow.evaluaciones.api.dto.gateway.GroupItemDto();
        grupo.setGroupId("GRP-01");
        grupo.setCode("G-01");
        grupo.setTeacherName("Dr. Pérez");
        grupo.setTeacherIdentityNumber("1234567");
        when(unitepcGatewayClient.getGroups(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any()))
                .thenReturn(List.of(grupo));

        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));
        RolExamen entidadPrevia = RolExamen.builder().id("ROL-IMPRESO-001").materiaCodigo("MED-101").grupo("G-01").build();
        when(mapper.toEntity(dto)).thenReturn(entidadPrevia);
        when(rolExamenRepository.save(rol)).thenReturn(rol);
        when(mapper.toResponseDto(rol)).thenReturn(new com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto());

        service.actualizar(rol.getId(), dto, authAdmin);

        verify(politicaTiempoEvaluacionesService).exigirEdicionPermitida(rol, dto.getFecha(), dto.getHorario(), authAdmin);
        verify(rolExamenRepository).save(rol);

        ArgumentCaptor<AuditoriaEvaluacion> captor = ArgumentCaptor.forClass(AuditoriaEvaluacion.class);
        verify(auditoriaRepository).save(captor.capture());
        assertThat(captor.getValue().getAccion()).isEqualTo("REPROGRAMACION_FECHA_ADMINISTRADOR");
    }

    @Test
    void actualizarRechazaANoAdministradorEnEstadoAvanzado() {
        Authentication authDirector = org.mockito.Mockito.mock(Authentication.class);
        when(politicaTiempoEvaluacionesService.esAdministrador(authDirector)).thenReturn(false);

        RolExamen rol = RolExamen.builder()
                .id("ROL-IMPRESO-002")
                .estadoFlujo(EstadoFlujo.IMPRESO)
                .fecha(LocalDate.of(2026, 9, 14))
                .build();

        RolExamenRequestDto dto = RolExamenRequestDto.builder()
                .id("ROL-IMPRESO-002")
                .fecha(LocalDate.of(2026, 9, 28))
                .build();

        when(rolExamenRepository.findById(rol.getId())).thenReturn(Optional.of(rol));

        assertThatThrownBy(() -> service.actualizar(rol.getId(), dto, authDirector))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("Solo se puede editar un rol de examen en estado PROGRAMADO o VALIDADO");

        verify(rolExamenRepository, never()).save(rol);
    }

    @Test
    void reprogramarRangoParaCarreraExitoso() {
        Authentication authAdmin = org.mockito.Mockito.mock(Authentication.class);
        when(politicaTiempoEvaluacionesService.esAdministrador(authAdmin)).thenReturn(true);

        RolExamen rol1 = RolExamen.builder()
                .id("ROL-01")
                .sedeCodigo("CBB")
                .carreraCodigo("MED")
                .fecha(LocalDate.of(2026, 9, 14))
                .estadoFlujo(EstadoFlujo.PROGRAMADO)
                .build();

        RolExamen rol2 = RolExamen.builder()
                .id("ROL-02")
                .sedeCodigo("CBB")
                .carreraCodigo("MED")
                .fecha(LocalDate.of(2026, 9, 15))
                .estadoFlujo(EstadoFlujo.IMPRESO)
                .build();

        when(rolExamenRepository.findBySedeCodigoAndCarreraCodigo("CBB", "MED"))
                .thenReturn(List.of(rol1, rol2));
        when(rolExamenRepository.save(org.mockito.ArgumentMatchers.any(RolExamen.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
        when(mapper.toResponseDto(org.mockito.ArgumentMatchers.any(RolExamen.class)))
                .thenAnswer(invocation -> {
                    RolExamen r = invocation.getArgument(0);
                    return com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto.builder()
                            .id(r.getId())
                            .fecha(r.getFecha())
                            .build();
                });

        ReprogramarRangoRequestDto dto = ReprogramarRangoRequestDto.builder()
                .sedeCodigo("CBB")
                .carreraCodigo("MED")
                .fechaDesdeOrigen(LocalDate.of(2026, 9, 14))
                .fechaHastaOrigen(LocalDate.of(2026, 9, 15))
                .fechaNuevaInicio(LocalDate.of(2026, 9, 28))
                .motivo("Suspensión por contingencia")
                .build();

        ReprogramarRangoResponseDto res = service.reprogramarRangoParaCarrera(dto, authAdmin);

        assertThat(res.getTotalReprogramados()).isEqualTo(2);
        assertThat(rol1.getFecha()).isEqualTo(LocalDate.of(2026, 9, 28));
        assertThat(rol2.getFecha()).isEqualTo(LocalDate.of(2026, 9, 29));
        verify(auditoriaRepository, org.mockito.Mockito.times(2)).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void reprogramarRangoRechazaNoAdministrador() {
        Authentication authDirector = org.mockito.Mockito.mock(Authentication.class);
        when(politicaTiempoEvaluacionesService.esAdministrador(authDirector)).thenReturn(false);

        ReprogramarRangoRequestDto dto = ReprogramarRangoRequestDto.builder()
                .sedeCodigo("CBB")
                .carreraCodigo("MED")
                .fechaDesdeOrigen(LocalDate.of(2026, 9, 14))
                .fechaHastaOrigen(LocalDate.of(2026, 9, 15))
                .fechaNuevaInicio(LocalDate.of(2026, 9, 28))
                .build();

        assertThatThrownBy(() -> service.reprogramarRangoParaCarrera(dto, authDirector))
                .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    }

    @Test
    void transicionarEstadoPermiteCalificadoAConfirmado() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-CONF-1")
                .estadoFlujo(EstadoFlujo.CALIFICADO)
                .modalidad(ModalidadExamen.PRESENCIAL_SIN_CARTILLA)
                .build();

        when(rolExamenRepository.findById("ROL-CONF-1")).thenReturn(Optional.of(rol));
        when(rolExamenRepository.save(org.mockito.ArgumentMatchers.any(RolExamen.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        TransicionEstadoRequestDto request = TransicionEstadoRequestDto.builder()
                .nuevoEstado(EstadoFlujo.CONFIRMADO)
                .motivo("Recepción de planilla impresa y firmada")
                .usuario("evaluaciones_admin")
                .ipOrigen("127.0.0.1")
                .build();

        service.transicionarEstado("ROL-CONF-1", request);

        assertThat(rol.getEstadoFlujo()).isEqualTo(EstadoFlujo.CONFIRMADO);
        verify(auditoriaRepository).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void listarEstudiantesRezagados_consolidaEscritosYOralesSinDuplicados() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-REZ-1")
                .estadoFlujo(EstadoFlujo.CALIFICADO)
                .modalidad(ModalidadExamen.PRESENCIAL_CARTILLA)
                .build();
        when(rolExamenRepository.findById("ROL-REZ-1")).thenReturn(Optional.of(rol));

        com.xpertiflow.evaluaciones.domain.entity.MapeoEstudianteVariante mEscrito =
                new com.xpertiflow.evaluaciones.domain.entity.MapeoEstudianteVariante();
        mEscrito.setRolExamenId("ROL-REZ-1");
        mEscrito.setCodigoEstudiante("1112475");
        mEscrito.setNombres("DIEGO JAVIER");
        mEscrito.setApellidoPaterno("SAAVEDRA");
        mEscrito.setApellidoMaterno("");
        mEscrito.setLetraVariante("D");
        mEscrito.setEsRezagado(true);
        mEscrito.setRezagadoGeneradoPor("admin");
        when(mapeoRepository.findByRolExamenIdAndEsRezagadoTrue("ROL-REZ-1")).thenReturn(List.of(mEscrito));

        com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr cEscrito =
                new com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr();
        cEscrito.setRolExamenId("ROL-REZ-1");
        cEscrito.setCodigoEstudiante("1112475");
        cEscrito.setEstudianteNombreCompleto("DIEGO JAVIER SAAVEDRA");
        cEscrito.setLetraVariante("D");
        cEscrito.setNotaSobre100(new java.math.BigDecimal("72.50"));
        cEscrito.setEstadoCalificacion("APROBADO");
        cEscrito.setEsReprogramado(true);
        cEscrito.setSincronizadoSea(false);

        com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr cOral =
                new com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr();
        cOral.setRolExamenId("ROL-REZ-1");
        cOral.setCodigoEstudiante("1112944");
        cOral.setEstudianteNombreCompleto("JHON JAIRO NINA");
        cOral.setLetraVariante("A");
        cOral.setNotaSobre100(new java.math.BigDecimal("65.00"));
        cOral.setEstadoCalificacion("APROBADO");
        cOral.setEsReprogramado(true);
        cOral.setMotivoReprogramacion("Oral reprogramado autorizado");
        cOral.setSincronizadoSea(true);

        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc("ROL-REZ-1"))
                .thenReturn(List.of(cEscrito, cOral));

        var lista = service.listarEstudiantesRezagados("ROL-REZ-1", null);

        assertThat(lista).hasSize(2);
        assertThat(lista.get(0).getCodigoEstudiante()).isEqualTo("1112475");
        assertThat(lista.get(0).getOrigen()).isEqualTo("ESCRITO_REZAGADO");
        assertThat(lista.get(0).getLetraVariante()).isEqualTo("D");
        assertThat(lista.get(0).getNotaSobre100()).isEqualByComparingTo("72.50");
        assertThat(lista.get(1).getCodigoEstudiante()).isEqualTo("1112944");
        assertThat(lista.get(1).getOrigen()).isEqualTo("ORAL_REPROGRAMADO");
        assertThat(lista.get(1).getSincronizadoSea()).isTrue();
    }

    @Test
    void programarReprogramacion_creaAgendaConEstudiantesYRegistraAuditoriaParaFinalYParciales() {
        LocalDate fechaOriginal = LocalDate.now().minusDays(1);
        LocalDate fechaAgenda = LocalDate.now().plusDays(2);
        RolExamen rol = RolExamen.builder()
                .id("ROL-PROG-1")
                .tipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.PRIMER_PARCIAL)
                .estadoFlujo(EstadoFlujo.GENERADO)
                .fecha(fechaOriginal)
                .build();
        Authentication auth = org.mockito.Mockito.mock(Authentication.class);
        when(auth.getName()).thenReturn("director.sistemas");
        when(rolExamenRepository.findById("ROL-PROG-1")).thenReturn(Optional.of(rol));
        when(accesoAcademicoService.puedeAcceder(rol, auth)).thenReturn(true);
        when(reprogramacionProgramadaRepository.save(org.mockito.ArgumentMatchers.any()))
                .thenAnswer(inv -> {
                    com.xpertiflow.evaluaciones.domain.entity.ReprogramacionProgramada ag = inv.getArgument(0);
                    ag.setId(42L);
                    return ag;
                });

        var req = com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaRequestDto.builder()
                .fechaReprogramada(fechaAgenda)
                .horario("10:00 - 11:30")
                .aula("Aula 301")
                .observacion("Justificativo médico")
                .estudiantes(List.of(
                        com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaRequestDto.EstudianteSeleccionado.builder()
                                .codigoEstudiante("1112475")
                                .nombreCompleto("SAAVEDRA DIEGO")
                                .motivo("Reposo")
                                .build(),
                        com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaRequestDto.EstudianteSeleccionado.builder()
                                .codigoEstudiante("1112475")
                                .nombreCompleto("SAAVEDRA DIEGO")
                                .build()
                ))
                .build();

        var res = service.programarReprogramacion("ROL-PROG-1", req, auth);

        assertThat(res.getId()).isEqualTo(42L);
        assertThat(res.getEstado()).isEqualTo("PROGRAMADO");
        assertThat(res.getFechaReprogramada()).isEqualTo(fechaAgenda);
        assertThat(res.getHorario()).isEqualTo("10:00 - 11:30");
        assertThat(res.getProgramadoPor()).isEqualTo("director.sistemas");
        assertThat(res.getEstudiantes()).hasSize(1);
        assertThat(res.getEstudiantes().get(0).getCodigoEstudiante()).isEqualTo("1112475");
        verify(auditoriaRepository).save(org.mockito.ArgumentMatchers.any(AuditoriaEvaluacion.class));
    }

    @Test
    void programarReprogramacion_rechazaSegundaInstanciaYFechaPasada() {
        RolExamen rol2da = RolExamen.builder()
                .id("ROL-2I")
                .tipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.SEGUNDA_INSTANCIA)
                .estadoFlujo(EstadoFlujo.GENERADO)
                .build();
        when(rolExamenRepository.findById("ROL-2I")).thenReturn(Optional.of(rol2da));

        var req = com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaRequestDto.builder()
                .fechaReprogramada(LocalDate.now().plusDays(1))
                .horario("08:00 - 09:30")
                .estudiantes(List.of(com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaRequestDto.EstudianteSeleccionado.builder()
                        .codigoEstudiante("1112475").build()))
                .build();

        assertThatThrownBy(() -> service.programarReprogramacion("ROL-2I", req, null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("2da Instancia");

        RolExamen rolFinal = RolExamen.builder()
                .id("ROL-FIN")
                .tipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.FINAL)
                .estadoFlujo(EstadoFlujo.GENERADO)
                .fecha(LocalDate.now().minusDays(3))
                .build();
        when(rolExamenRepository.findById("ROL-FIN")).thenReturn(Optional.of(rolFinal));
        req.setFechaReprogramada(LocalDate.now().minusDays(1));

        assertThatThrownBy(() -> service.programarReprogramacion("ROL-FIN", req, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("anterior a la fecha actual");
    }

    @Test
    void cancelarReprogramacion_rechazaSiYaFueGeneradoOEstadoAvanzado() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-FIN-2")
                .tipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.FINAL)
                .estadoFlujo(EstadoFlujo.GENERADO)
                .build();
        var ag = com.xpertiflow.evaluaciones.domain.entity.ReprogramacionProgramada.builder()
                .id(99L)
                .rolExamenId("ROL-FIN-2")
                .estado("GENERADO")
                .build();
        Authentication authAdmin = new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                "admin", "n/a",
                List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_ADMINISTRADOR_SISTEMA")));
        when(rolExamenRepository.findById("ROL-FIN-2")).thenReturn(Optional.of(rol));
        when(accesoAcademicoService.puedeAcceder(rol, authAdmin)).thenReturn(true);
        when(reprogramacionProgramadaRepository.findWithEstudiantesById(99L)).thenReturn(Optional.of(ag));

        assertThatThrownBy(() -> service.cancelarReprogramacion("ROL-FIN-2", 99L, authAdmin))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("ya fue generado o calificado");

        Authentication authDir = new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                "dir.sis", "n/a",
                List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_DIRECTOR_CARRERA")));
        assertThatThrownBy(() -> service.cancelarReprogramacion("ROL-FIN-2", 99L, authDir))
                .isInstanceOf(org.springframework.security.access.AccessDeniedException.class)
                .hasMessageContaining("solo el Administrador");
    }

    @Test
    void listarEstudiantesRezagados_incluyeAgendadosPendientesDeDireccion() {
        RolExamen rol = RolExamen.builder()
                .id("ROL-AG-1")
                .estadoFlujo(EstadoFlujo.GENERADO)
                .modalidad(ModalidadExamen.PRESENCIAL_CARTILLA)
                .build();
        when(rolExamenRepository.findById("ROL-AG-1")).thenReturn(Optional.of(rol));
        when(mapeoRepository.findByRolExamenIdAndEsRezagadoTrue("ROL-AG-1")).thenReturn(List.of());
        when(calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc("ROL-AG-1")).thenReturn(List.of());

        var ag = com.xpertiflow.evaluaciones.domain.entity.ReprogramacionProgramada.builder()
                .id(10L)
                .rolExamenId("ROL-AG-1")
                .fechaReprogramada(LocalDate.now().plusDays(1))
                .horario("14:00 - 15:30")
                .estado("PROGRAMADO")
                .programadoPor("dir.sistemas")
                .estudiantes(List.of(
                        com.xpertiflow.evaluaciones.domain.entity.ReprogramacionEstudiante.builder()
                                .codigoEstudiante("1113004")
                                .nombreCompleto("CRUZ PAOLA")
                                .motivo("Viaje oficial")
                                .estadoIndividual("PROGRAMADO")
                                .build()
                ))
                .build();
        when(reprogramacionProgramadaRepository.findByRolExamenIdAndEstadoNotOrderByFechaReprogramadaAscIdAsc("ROL-AG-1", "CANCELADO"))
                .thenReturn(List.of(ag));

        var lista = service.listarEstudiantesRezagados("ROL-AG-1", null);

        assertThat(lista).hasSize(1);
        assertThat(lista.get(0).getOrigen()).isEqualTo("AGENDADO_DIRECCION");
        assertThat(lista.get(0).getEstadoCalificacion()).isEqualTo("AGENDADO");
        assertThat(lista.get(0).getHorarioProgramado()).isEqualTo("14:00 - 15:30");
    }

    @Test
    void actualizarReprogramacion_permiteQuitarPreseleccionadosYAgregarNuevosEnEstadoProgramado() {
        LocalDate fechaOriginal = LocalDate.now().minusDays(2);
        LocalDate fechaAgendada = LocalDate.now().plusDays(1);
        RolExamen rol = RolExamen.builder()
                .id("ROL-UPD-1")
                .tipoParcial(com.xpertiflow.evaluaciones.domain.enums.TipoParcial.FINAL)
                .estadoFlujo(EstadoFlujo.GENERADO)
                .fecha(fechaOriginal)
                .build();
        var est1 = com.xpertiflow.evaluaciones.domain.entity.ReprogramacionEstudiante.builder()
                .id(1L).codigoEstudiante("1112475").nombreCompleto("SAAVEDRA DIEGO").motivo("Anterior").estadoIndividual("PROGRAMADO").build();
        var est2 = com.xpertiflow.evaluaciones.domain.entity.ReprogramacionEstudiante.builder()
                .id(2L).codigoEstudiante("1112944").nombreCompleto("NINA JHON").estadoIndividual("PROGRAMADO").build();
        var ag = com.xpertiflow.evaluaciones.domain.entity.ReprogramacionProgramada.builder()
                .id(77L)
                .rolExamenId("ROL-UPD-1")
                .fechaReprogramada(fechaAgendada)
                .horario("08:30 - 10:00")
                .estado("PROGRAMADO")
                .programadoPor("dir.sis")
                .estudiantes(new java.util.ArrayList<>(List.of(est1, est2)))
                .build();
        est1.setReprogramacion(ag);
        est2.setReprogramacion(ag);

        Authentication authDirector = new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                "dir.sis", "n/a",
                List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_DIRECTOR_CARRERA")));
        when(rolExamenRepository.findById("ROL-UPD-1")).thenReturn(Optional.of(rol));
        when(accesoAcademicoService.puedeAcceder(rol, authDirector)).thenReturn(true);
        when(reprogramacionProgramadaRepository.findWithEstudiantesById(77L)).thenReturn(Optional.of(ag));
        when(reprogramacionProgramadaRepository.save(ag)).thenReturn(ag);

        var reqMismaFechaHora = com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaRequestDto.builder()
                .fechaReprogramada(fechaAgendada)
                .horario("08:30 - 10:00")
                .estudiantes(List.of(
                        com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaRequestDto.EstudianteSeleccionado.builder()
                                .codigoEstudiante("1112475").nombreCompleto("SAAVEDRA DIEGO").motivo("Observación actualizada").build(),
                        com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaRequestDto.EstudianteSeleccionado.builder()
                                .codigoEstudiante("1113004").nombreCompleto("CRUZ PAOLA").motivo("Agregado después").build()
                ))
                .build();

        var res = service.actualizarReprogramacion("ROL-UPD-1", 77L, reqMismaFechaHora, authDirector);

        assertThat(res.getEstudiantes()).hasSize(2);
        assertThat(res.getEstudiantes()).extracting("codigoEstudiante").containsExactly("1112475", "1113004");
        assertThat(res.getEstudiantes().get(0).getId()).isEqualTo(1L);
        assertThat(res.getEstudiantes().get(0).getMotivo()).isEqualTo("Observación actualizada");

        // Director no puede modificar fecha ni horario tras el registro
        var reqCambioHora = com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaRequestDto.builder()
                .fechaReprogramada(fechaAgendada.plusDays(1))
                .horario("10:00 - 11:30")
                .estudiantes(reqMismaFechaHora.getEstudiantes())
                .build();

        assertThatThrownBy(() -> service.actualizarReprogramacion("ROL-UPD-1", 77L, reqCambioHora, authDirector))
                .isInstanceOf(org.springframework.security.access.AccessDeniedException.class)
                .hasMessageContaining("solo el Administrador");

        // Administrador sí puede modificar fecha y horario mientras esté PROGRAMADO
        Authentication authAdmin = new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                "admin", "n/a",
                List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_ADMINISTRADOR_SISTEMA")));
        when(accesoAcademicoService.puedeAcceder(rol, authAdmin)).thenReturn(true);

        var resAdmin = service.actualizarReprogramacion("ROL-UPD-1", 77L, reqCambioHora, authAdmin);
        assertThat(resAdmin.getFechaReprogramada()).isEqualTo(fechaAgendada.plusDays(1));
        assertThat(resAdmin.getHorario()).isEqualTo("10:00 - 11:30");
    }
}
