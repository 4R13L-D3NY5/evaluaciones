package com.xpertiflow.evaluaciones.domain.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "sea_lotes_bonificaciones")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class LoteBonificacion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "sede_codigo", length = 30, nullable = false)
    private String sedeCodigo;

    @Column(name = "carrera_codigo", length = 40, nullable = false)
    private String carreraCodigo;

    @Builder.Default
    @Column(name = "tipo_parcial", length = 30, nullable = false)
    private String tipoParcial = "FINAL";

    @Column(name = "motivo", length = 180, nullable = false)
    private String motivo;

    @Column(name = "puntos_ponderados", precision = 6, scale = 2, nullable = false)
    private BigDecimal puntosPonderados;

    @Builder.Default
    @Column(name = "porcentaje_ponderacion_examen", precision = 6, scale = 2, nullable = false)
    private BigDecimal porcentajePonderacionExamen = new BigDecimal("30.00");

    @Column(name = "nombre_archivo", length = 255)
    private String nombreArchivo;

    @Builder.Default
    @Column(name = "total_estudiantes", nullable = false)
    private Integer totalEstudiantes = 0;

    @Builder.Default
    @Column(name = "activo", nullable = false)
    private Boolean activo = true;

    @Column(name = "creado_por", length = 100, nullable = false)
    private String creadoPor;

    @CreationTimestamp
    @Column(name = "creado_en", nullable = false, updatable = false)
    private LocalDateTime creadoEn;

    @Column(name = "anulado_por", length = 100)
    private String anuladoPor;

    @Column(name = "anulado_en")
    private LocalDateTime anuladoEn;

    @Builder.Default
    @OneToMany(mappedBy = "lote", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<BonificacionEstudiante> estudiantes = new ArrayList<>();
}
