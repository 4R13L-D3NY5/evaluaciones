package com.xpertiflow.evaluaciones.domain.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(name = "sea_bonificaciones_estudiantes")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class BonificacionEstudiante {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "lote_id", nullable = false)
    private LoteBonificacion lote;

    @Column(name = "sede_codigo", length = 30, nullable = false)
    private String sedeCodigo;

    @Column(name = "carrera_codigo", length = 40, nullable = false)
    private String carreraCodigo;

    @Builder.Default
    @Column(name = "tipo_parcial", length = 30, nullable = false)
    private String tipoParcial = "FINAL";

    @Column(name = "materia_codigo", length = 30, nullable = false)
    private String materiaCodigo;

    @Column(name = "grupo", length = 30, nullable = false)
    private String grupo;

    @Column(name = "codigo_estudiante", length = 30, nullable = false)
    private String codigoEstudiante;

    @Column(name = "nombre_estudiante", length = 200)
    private String nombreEstudiante;

    @Column(name = "observacion", length = 255)
    private String observacion;

    @CreationTimestamp
    @Column(name = "creado_en", nullable = false, updatable = false)
    private LocalDateTime creadoEn;
}
