package com.xpertiflow.evaluaciones.domain.repository;

import com.xpertiflow.evaluaciones.domain.entity.LoteBonificacion;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface LoteBonificacionRepository extends JpaRepository<LoteBonificacion, Long> {

    List<LoteBonificacion> findBySedeCodigoIgnoreCaseAndCarreraCodigoIgnoreCaseOrderByCreadoEnDesc(
            String sedeCodigo, String carreraCodigo);

    List<LoteBonificacion> findBySedeCodigoIgnoreCaseAndCarreraCodigoIgnoreCaseAndTipoParcialIgnoreCaseOrderByCreadoEnDesc(
            String sedeCodigo, String carreraCodigo, String tipoParcial);
}
