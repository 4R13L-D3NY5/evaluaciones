package com.xpertiflow.evaluaciones.domain.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(name = "sea_materia_proyeccion_estado", uniqueConstraints = {
        @UniqueConstraint(name = "uq_materia_proyeccion_estado", columnNames = {
                "gestion", "sede_codigo", "carrera_codigo", "materia_codigo", "grupo_codigo"
        })
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MateriaProyeccionEstado {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "gestion", length = 20, nullable = false)
    private String gestion;

    @Column(name = "sede_codigo", length = 20, nullable = false)
    private String sedeCodigo;

    @Column(name = "carrera_codigo", length = 30, nullable = false)
    private String carreraCodigo;

    @Column(name = "materia_codigo", length = 50, nullable = false)
    private String materiaCodigo;

    @Column(name = "grupo_codigo", length = 30, nullable = false)
    @Builder.Default
    private String grupoCodigo = "";

    @Column(name = "materia_nombre", length = 255)
    private String materiaNombre;

    @Column(name = "habilitada", nullable = false)
    @Builder.Default
    private Boolean habilitada = true;

    @Column(name = "usuario_actualizador", length = 100)
    private String usuarioActualizador;

    @UpdateTimestamp
    @Column(name = "actualizado_en", nullable = false)
    private LocalDateTime actualizadoEn;
}
