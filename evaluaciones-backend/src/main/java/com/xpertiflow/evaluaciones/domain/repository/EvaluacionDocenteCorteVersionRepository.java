package com.xpertiflow.evaluaciones.domain.repository;

import com.xpertiflow.evaluaciones.domain.entity.EvaluacionDocenteCorteVersion;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface EvaluacionDocenteCorteVersionRepository extends JpaRepository<EvaluacionDocenteCorteVersion, Long> {

    Optional<EvaluacionDocenteCorteVersion> findTopByGestionAndSedeCodigoAndCarreraCodigoOrderByVersionNumeroDesc(
            String gestion, String sedeCodigo, String carreraCodigo);

    List<EvaluacionDocenteCorteVersion> findByGestionAndSedeCodigoOrderByCarreraCodigoAscVersionNumeroDesc(
            String gestion, String sedeCodigo);

    List<EvaluacionDocenteCorteVersion> findByGestionAndSedeCodigoAndCarreraCodigoOrderByVersionNumeroDesc(
            String gestion, String sedeCodigo, String carreraCodigo);
}
