package com.xpertiflow.evaluaciones.domain.repository;

import com.xpertiflow.evaluaciones.domain.entity.UsuarioSistema;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface UsuarioSistemaRepository extends JpaRepository<UsuarioSistema, Long> {

    Optional<UsuarioSistema> findByUsuarioIgnoreCase(String usuario);

    Optional<UsuarioSistema> findByUsuario(String usuario);

    Optional<UsuarioSistema> findByCi(String ci);

    boolean existsByCi(String ci);

    List<UsuarioSistema> findByRolCodigoOrderByNombreCompletoAsc(String rolCodigo);

    List<UsuarioSistema> findAllByOrderByNombreCompletoAsc();

    @Query("SELECT u FROM UsuarioSistema u WHERE u.activo = true AND u.ci IS NOT NULL AND u.ci != '' " +
           "AND (:q IS NULL OR :q = '' OR LOWER(u.ci) LIKE LOWER(CONCAT('%', :q, '%')) OR LOWER(u.nombreCompleto) LIKE LOWER(CONCAT('%', :q, '%'))) " +
           "ORDER BY u.nombreCompleto ASC")
    List<UsuarioSistema> buscarDocentesActivos(@Param("q") String q, Pageable pageable);
}
