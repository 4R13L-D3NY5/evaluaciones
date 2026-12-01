package com.xpertiflow.evaluaciones.domain.repository;

import com.xpertiflow.evaluaciones.domain.entity.EvaluacionDocenteValidacionRol;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface EvaluacionDocenteValidacionRolRepository extends JpaRepository<EvaluacionDocenteValidacionRol, Long> {

    List<EvaluacionDocenteValidacionRol> findByGestionAndSedeCodigoAndCarreraCodigo(
            String gestion, String sedeCodigo, String carreraCodigo);

    List<EvaluacionDocenteValidacionRol> findByGestionAndSedeCodigo(
            String gestion, String sedeCodigo);

    Optional<EvaluacionDocenteValidacionRol> findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoCodigoAndDocenteCiAndNivelRol(
            String gestion, String sedeCodigo, String carreraCodigo, String materiaCodigo, String grupoCodigo, String docenteCi, String nivelRol);
}
