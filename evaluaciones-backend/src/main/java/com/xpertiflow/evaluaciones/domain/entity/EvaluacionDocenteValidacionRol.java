package com.xpertiflow.evaluaciones.domain.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(name = "sea_evaluacion_docente_validaciones_rol", uniqueConstraints = {
        @UniqueConstraint(name = "uq_val_materia_docente_nivel", columnNames = {
                "gestion", "sede_codigo", "carrera_codigo", "materia_codigo", "grupo_codigo", "docente_ci", "nivel_rol"
        })
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EvaluacionDocenteValidacionRol {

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

    @Column(name = "grupo_codigo", length = 100, nullable = false)
    @Builder.Default
    private String grupoCodigo = "";

    @Column(name = "docente_ci", length = 30, nullable = false)
    @Builder.Default
    private String docenteCi = "";

    @Column(name = "docente_nombre", length = 150, nullable = false)
    @Builder.Default
    private String docenteNombre = "";

    /**
     * Nivel: 'DIRECTOR_CARRERA', 'DIRECTOR_ACADEMICO', 'VICERRECTOR_INSTITUCIONAL'
     */
    @Column(name = "nivel_rol", length = 40, nullable = false)
    private String nivelRol;

    /**
     * Estado: 'VALIDADO' o 'OBSERVADO'
     */
    @Column(name = "estado", length = 20, nullable = false)
    @Builder.Default
    private String estado = "VALIDADO";

    @Column(name = "observacion", columnDefinition = "TEXT")
    private String observacion;

    @Column(name = "adjunto_pdf_nombre", length = 255)
    private String adjuntoPdfNombre;

    @Column(name = "adjunto_pdf_url", length = 500)
    private String adjuntoPdfUrl;

    @Column(name = "adjunto_pdf_tamano_bytes")
    private Long adjuntoPdfTamanoBytes;

    @Column(name = "usuario_id")
    private Long usuarioId;

    @Column(name = "usuario_nombre", length = 150, nullable = false)
    private String usuarioNombre;

    @CreationTimestamp
    @Column(name = "creado_en", updatable = false)
    private LocalDateTime creadoEn;

    @UpdateTimestamp
    @Column(name = "actualizado_en")
    private LocalDateTime actualizadoEn;
}
