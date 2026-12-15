package com.xpertiflow.evaluaciones.application;

import com.xpertiflow.evaluaciones.domain.entity.ReprogramacionEstudiante;
import com.xpertiflow.evaluaciones.domain.entity.ReprogramacionProgramada;
import com.xpertiflow.evaluaciones.domain.repository.ReprogramacionProgramadaRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ReprogramacionAgendaSyncServiceTest {

    @Mock
    private ReprogramacionProgramadaRepository repository;

    private ReprogramacionAgendaSyncService service;

    @BeforeEach
    void setUp() {
        service = new ReprogramacionAgendaSyncService(repository);
    }

    @Test
    void transicionaAgendaDeProgramadoAGeneradoYCalificado() {
        ReprogramacionProgramada ag = ReprogramacionProgramada.builder()
                .id(15L)
                .rolExamenId("ROL-SYNC-1")
                .fechaReprogramada(LocalDate.now().plusDays(1))
                .horario("09:00 - 10:30")
                .estado("PROGRAMADO")
                .programadoPor("director")
                .build();
        ReprogramacionEstudiante e1 = ReprogramacionEstudiante.builder()
                .reprogramacion(ag).codigoEstudiante("1001").estadoIndividual("PROGRAMADO").build();
        ReprogramacionEstudiante e2 = ReprogramacionEstudiante.builder()
                .reprogramacion(ag).codigoEstudiante("1002").estadoIndividual("PROGRAMADO").build();
        ag.setEstudiantes(List.of(e1, e2));

        when(repository.findByRolExamenIdAndEstadoInOrderByFechaReprogramadaAscIdAsc("ROL-SYNC-1", List.of("PROGRAMADO")))
                .thenReturn(List.of(ag));

        service.marcarComoGeneradas("ROL-SYNC-1", Set.of("1001", "1002"), "REZ-JOB-1");

        assertThat(ag.getEstado()).isEqualTo("GENERADO");
        assertThat(ag.getJobGeneracionId()).isEqualTo("REZ-JOB-1");
        assertThat(e1.getEstadoIndividual()).isEqualTo("GENERADO");
        assertThat(e2.getEstadoIndividual()).isEqualTo("GENERADO");

        when(repository.findByRolExamenIdAndEstadoInOrderByFechaReprogramadaAscIdAsc("ROL-SYNC-1", List.of("PROGRAMADO", "GENERADO")))
                .thenReturn(List.of(ag));

        service.marcarEstudianteCalificado("ROL-SYNC-1", "1001");
        assertThat(e1.getEstadoIndividual()).isEqualTo("CALIFICADO");
        assertThat(ag.getEstado()).isEqualTo("GENERADO");

        service.marcarEstudianteCalificado("ROL-SYNC-1", "1002");
        assertThat(e2.getEstadoIndividual()).isEqualTo("CALIFICADO");
        assertThat(ag.getEstado()).isEqualTo("CALIFICADO");
        verify(repository, org.mockito.Mockito.times(3)).save(ag);
    }
}
