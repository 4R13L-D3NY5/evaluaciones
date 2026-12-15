package com.xpertiflow.evaluaciones.application;

import com.xpertiflow.evaluaciones.domain.entity.ReprogramacionEstudiante;
import com.xpertiflow.evaluaciones.domain.entity.ReprogramacionProgramada;
import com.xpertiflow.evaluaciones.domain.repository.ReprogramacionProgramadaRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;

/**
 * Keeps scheduled makeup exam agendas synchronized as exams are generated and graded.
 */
@Service
@RequiredArgsConstructor
public class ReprogramacionAgendaSyncService {

    private final ReprogramacionProgramadaRepository reprogramacionProgramadaRepository;

    @Transactional
    public void marcarComoGeneradas(String rolExamenId, Set<String> codigosEstudiantes, String jobId) {
        if (reprogramacionProgramadaRepository == null || rolExamenId == null
                || codigosEstudiantes == null || codigosEstudiantes.isEmpty()) {
            return;
        }
        List<ReprogramacionProgramada> pendientes = reprogramacionProgramadaRepository
                .findByRolExamenIdAndEstadoInOrderByFechaReprogramadaAscIdAsc(rolExamenId, List.of("PROGRAMADO"));
        for (ReprogramacionProgramada ag : pendientes) {
            if (ag.getEstudiantes() == null || ag.getEstudiantes().isEmpty()) {
                continue;
            }
            boolean huboCambio = false;
            for (ReprogramacionEstudiante est : ag.getEstudiantes()) {
                if (est.getCodigoEstudiante() != null
                        && codigosEstudiantes.contains(est.getCodigoEstudiante().trim())
                        && "PROGRAMADO".equalsIgnoreCase(est.getEstadoIndividual())) {
                    est.setEstadoIndividual("GENERADO");
                    huboCambio = true;
                }
            }
            if (huboCambio) {
                boolean todosAvanzaron = ag.getEstudiantes().stream()
                        .allMatch(e -> "GENERADO".equalsIgnoreCase(e.getEstadoIndividual())
                                || "CALIFICADO".equalsIgnoreCase(e.getEstadoIndividual()));
                if (todosAvanzaron) {
                    ag.setEstado("GENERADO");
                }
                if (jobId != null && !jobId.isBlank()) {
                    ag.setJobGeneracionId(jobId);
                }
                reprogramacionProgramadaRepository.save(ag);
            }
        }
    }

    @Transactional
    public void marcarEstudianteCalificado(String rolExamenId, String codigoEstudiante) {
        if (reprogramacionProgramadaRepository == null || rolExamenId == null
                || codigoEstudiante == null || codigoEstudiante.isBlank()) {
            return;
        }
        String codigo = codigoEstudiante.trim();
        List<ReprogramacionProgramada> activas = reprogramacionProgramadaRepository
                .findByRolExamenIdAndEstadoInOrderByFechaReprogramadaAscIdAsc(
                        rolExamenId, List.of("PROGRAMADO", "GENERADO"));
        for (ReprogramacionProgramada ag : activas) {
            if (ag.getEstudiantes() == null || ag.getEstudiantes().isEmpty()) {
                continue;
            }
            boolean huboCambio = false;
            for (ReprogramacionEstudiante est : ag.getEstudiantes()) {
                if (est.getCodigoEstudiante() != null
                        && codigo.equals(est.getCodigoEstudiante().trim())
                        && !"CALIFICADO".equalsIgnoreCase(est.getEstadoIndividual())) {
                    est.setEstadoIndividual("CALIFICADO");
                    huboCambio = true;
                }
            }
            if (huboCambio) {
                boolean todosCalificados = ag.getEstudiantes().stream()
                        .allMatch(e -> "CALIFICADO".equalsIgnoreCase(e.getEstadoIndividual()));
                if (todosCalificados) {
                    ag.setEstado("CALIFICADO");
                }
                reprogramacionProgramadaRepository.save(ag);
            }
        }
    }
}
