package com.xpertiflow.evaluaciones.domain.repository;

import com.xpertiflow.evaluaciones.domain.entity.MateriaProyeccionEstado;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface MateriaProyeccionEstadoRepository extends JpaRepository<MateriaProyeccionEstado, Long> {

    List<MateriaProyeccionEstado> findByGestionAndSedeCodigoAndCarreraCodigo(
            String gestion, String sedeCodigo, String carreraCodigo);

    Optional<MateriaProyeccionEstado> findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoCodigo(
            String gestion, String sedeCodigo, String carreraCodigo, String materiaCodigo, String grupoCodigo);
}
