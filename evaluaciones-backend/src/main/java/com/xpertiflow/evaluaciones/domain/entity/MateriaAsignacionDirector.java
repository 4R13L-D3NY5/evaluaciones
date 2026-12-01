package com.xpertiflow.evaluaciones.domain.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "sea_materia_asignacion_director", uniqueConstraints = {
        @UniqueConstraint(name = "uq_asig_director_materia_grupo", columnNames = {
                "gestion", "sede_codigo", "carrera_codigo", "materia_codigo", "grupo_codigo"
        })
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MateriaAsignacionDirector {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "gestion", length = 30, nullable = false)
    private String gestion;

    @Column(name = "sede_codigo", length = 30, nullable = false)
    private String sedeCodigo;

    @Column(name = "carrera_codigo", length = 50, nullable = false)
    private String carreraCodigo;

    @Column(name = "materia_codigo", length = 50, nullable = false)
    private String materiaCodigo;

    @Column(name = "materia_nombre", length = 150, nullable = false)
    private String materiaNombre;

    @Column(name = "semestre", nullable = false)
    @Builder.Default
    private Integer semestre = 1;

    @Column(name = "syllabus_course_id", length = 100)
    private String syllabusCourseId;

    @Column(name = "grupo_codigo", length = 50, nullable = false)
    private String grupoCodigo;

    @Column(name = "tipo_grupo", length = 20, nullable = false)
    @Builder.Default
    private String tipoGrupo = "TA";

    @Column(name = "es_grupo_nuevo", nullable = false)
    @Builder.Default
    private Boolean esGrupoNuevo = false;

    @Column(name = "es_reasignacion_materia", nullable = false)
    @Builder.Default
    private Boolean esReasignacionMateria = false;

    @Column(name = "origen_materia_codigo", length = 50)
    private String origenMateriaCodigo;

    @Column(name = "origen_materia_nombre", length = 255)
    private String origenMateriaNombre;

    @Column(name = "origen_grupo_codigo", length = 30)
    private String origenGrupoCodigo;

    @Column(name = "nota_director_arrastrada", precision = 6, scale = 2)
    private BigDecimal notaDirectorArrastrada;

    @Column(name = "nota_estudiantes_arrastrada", precision = 6, scale = 2)
    private BigDecimal notaEstudiantesArrastrada;

    @Column(name = "nota_final_arrastrada", precision = 6, scale = 2)
    private BigDecimal notaFinalArrastrada;

    @Column(name = "estado_ratificacion_arrastrado", length = 30)
    private String estadoRatificacionArrastrado;

    @Column(name = "docente_ci", length = 30, nullable = false)
    private String docenteCi;

    @Column(name = "docente_nombre", length = 150, nullable = false)
    private String docenteNombre;

    @Column(name = "usuario_creador", length = 100, nullable = false)
    private String usuarioCreador;

    @CreationTimestamp
    @Column(name = "creado_en", updatable = false)
    private LocalDateTime creadoEn;

    @UpdateTimestamp
    @Column(name = "actualizado_en")
    private LocalDateTime actualizadoEn;
}
