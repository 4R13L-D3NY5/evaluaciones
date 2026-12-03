package com.xpertiflow.evaluaciones.domain.repository;

import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface RolExamenRepository extends JpaRepository<RolExamen, String> {

    List<RolExamen> findByEstadoFlujo(EstadoFlujo estadoFlujo);

    List<RolExamen> findBySedeCodigo(String sedeCodigo);

    List<RolExamen> findByCarreraCodigo(String carreraCodigo);

    List<RolExamen> findBySedeCodigoAndCarreraCodigo(String sedeCodigo, String carreraCodigo);

    List<RolExamen> findByMateriaCodigoAndGrupo(String materiaCodigo, String grupo);

    List<RolExamen> findBySedeCodigoAndMateriaCodigoAndTipoParcialAndEstadoFlujoNot(
            String sedeCodigo, String materiaCodigo, com.xpertiflow.evaluaciones.domain.enums.TipoParcial tipoParcial,
            EstadoFlujo estadoExcluido);

    List<RolExamen> findByDocenteCi(String docenteCi);

    /**
     * Busca la última programación vigente del grupo y parcial.
     * SUSPENDIDO representa una baja lógica y no debe bloquear una nueva importación.
     */
    Optional<RolExamen> findTopBySeaGroupIdAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
            String seaGroupId, com.xpertiflow.evaluaciones.domain.enums.TipoParcial tipoParcial,
            EstadoFlujo estadoExcluido);

    Optional<RolExamen> findTopBySedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
            String sedeCodigo, String carreraCodigo, String materiaCodigo, String grupo,
            com.xpertiflow.evaluaciones.domain.enums.TipoParcial tipoParcial,
            EstadoFlujo estadoExcluido);

    Optional<RolExamen> findTopByMateriaCodigoAndGrupoAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
            String materiaCodigo, String grupo, com.xpertiflow.evaluaciones.domain.enums.TipoParcial tipoParcial,
            EstadoFlujo estadoExcluido);

    List<RolExamen> findBySeaGroupIdOrderByVersionDesc(String seaGroupId);

    Optional<RolExamen> findTopBySeaGroupIdOrderByVersionDesc(String seaGroupId);
}
