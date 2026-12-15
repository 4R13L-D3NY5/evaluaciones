package com.xpertiflow.evaluaciones.domain.repository;

import com.xpertiflow.evaluaciones.domain.entity.ReprogramacionProgramada;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ReprogramacionProgramadaRepository extends JpaRepository<ReprogramacionProgramada, Long> {

    @EntityGraph(attributePaths = "estudiantes")
    List<ReprogramacionProgramada> findByRolExamenIdAndEstadoNotOrderByFechaReprogramadaAscIdAsc(
            String rolExamenId, String estadoExcluido);

    @EntityGraph(attributePaths = "estudiantes")
    List<ReprogramacionProgramada> findByRolExamenIdInAndEstadoNotOrderByFechaReprogramadaAscIdAsc(
            Collection<String> rolExamenIds, String estadoExcluido);

    @EntityGraph(attributePaths = "estudiantes")
    List<ReprogramacionProgramada> findByRolExamenIdAndEstadoInOrderByFechaReprogramadaAscIdAsc(
            String rolExamenId, Collection<String> estados);

    @EntityGraph(attributePaths = "estudiantes")
    Optional<ReprogramacionProgramada> findWithEstudiantesById(Long id);
}
