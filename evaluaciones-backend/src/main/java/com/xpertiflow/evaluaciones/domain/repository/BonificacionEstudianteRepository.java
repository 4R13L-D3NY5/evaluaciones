package com.xpertiflow.evaluaciones.domain.repository;

import com.xpertiflow.evaluaciones.domain.entity.BonificacionEstudiante;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface BonificacionEstudianteRepository extends JpaRepository<BonificacionEstudiante, Long> {

    @Query("""
            SELECT b FROM BonificacionEstudiante b
            JOIN FETCH b.lote l
            WHERE l.activo = true
              AND UPPER(TRIM(b.sedeCodigo)) = UPPER(TRIM(:sedeCodigo))
              AND UPPER(TRIM(b.carreraCodigo)) = UPPER(TRIM(:carreraCodigo))
              AND UPPER(TRIM(b.materiaCodigo)) = UPPER(TRIM(:materiaCodigo))
              AND UPPER(TRIM(b.grupo)) = UPPER(TRIM(:grupo))
              AND UPPER(TRIM(b.tipoParcial)) = UPPER(TRIM(:tipoParcial))
            ORDER BY l.creadoEn ASC, b.id ASC
            """)
    List<BonificacionEstudiante> findActivasByGrupo(
            @Param("sedeCodigo") String sedeCodigo,
            @Param("carreraCodigo") String carreraCodigo,
            @Param("materiaCodigo") String materiaCodigo,
            @Param("grupo") String grupo,
            @Param("tipoParcial") String tipoParcial);

    @Query("""
            SELECT b FROM BonificacionEstudiante b
            JOIN FETCH b.lote l
            WHERE l.activo = true
              AND UPPER(TRIM(b.sedeCodigo)) = UPPER(TRIM(:sedeCodigo))
              AND UPPER(TRIM(b.carreraCodigo)) = UPPER(TRIM(:carreraCodigo))
            """)
    List<BonificacionEstudiante> findActivasBySedeYCarrera(
            @Param("sedeCodigo") String sedeCodigo,
            @Param("carreraCodigo") String carreraCodigo);

    List<BonificacionEstudiante> findByLoteIdOrderByMateriaCodigoAscGrupoAscNombreEstudianteAsc(Long loteId);
}
