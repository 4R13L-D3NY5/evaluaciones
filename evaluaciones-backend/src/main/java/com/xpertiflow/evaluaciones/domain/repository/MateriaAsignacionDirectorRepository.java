package com.xpertiflow.evaluaciones.domain.repository;

import com.xpertiflow.evaluaciones.domain.entity.MateriaAsignacionDirector;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface MateriaAsignacionDirectorRepository extends JpaRepository<MateriaAsignacionDirector, Long> {

    List<MateriaAsignacionDirector> findByGestionAndSedeCodigoAndCarreraCodigo(
            String gestion, String sedeCodigo, String carreraCodigo);

    List<MateriaAsignacionDirector> findByGestionAndSedeCodigo(
            String gestion, String sedeCodigo);

    Optional<MateriaAsignacionDirector> findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoCodigo(
            String gestion, String sedeCodigo, String carreraCodigo, String materiaCodigo, String grupoCodigo);
}
