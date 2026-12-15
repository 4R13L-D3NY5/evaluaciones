package com.xpertiflow.evaluaciones.domain.repository;

import com.xpertiflow.evaluaciones.domain.entity.MapeoEstudianteVariante;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface MapeoEstudianteVarianteRepository extends JpaRepository<MapeoEstudianteVariante, Long> {

    List<MapeoEstudianteVariante> findByRolExamenId(String rolExamenId);

    List<MapeoEstudianteVariante> findByRolExamenIdIn(List<String> rolesIds);

    List<MapeoEstudianteVariante> findByRolExamenIdInAndEsRezagadoTrue(Collection<String> rolesIds);

    List<MapeoEstudianteVariante> findByRolExamenIdAndEsRezagadoTrue(String rolExamenId);

    Optional<MapeoEstudianteVariante> findByRolExamenIdAndCodigoEstudiante(String rolExamenId, String codigoEstudiante);

    List<MapeoEstudianteVariante> findByCodigoEstudianteOrderByCreadoEnDesc(String codigoEstudiante);

    void deleteByRolExamenId(String rolExamenId);
}
