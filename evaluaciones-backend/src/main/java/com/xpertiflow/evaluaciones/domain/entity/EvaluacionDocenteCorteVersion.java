package com.xpertiflow.evaluaciones.domain.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@Table(
        name = "evaluacion_docente_corte_version",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_ed_corte_version",
                columnNames = {"gestion", "sede_codigo", "carrera_codigo", "version_numero"}
        )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EvaluacionDocenteCorteVersion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "gestion", nullable = false, length = 20)
    private String gestion;

    @Column(name = "sede_codigo", nullable = false, length = 20)
    private String sedeCodigo;

    @Column(name = "carrera_codigo", nullable = false, length = 30)
    private String carreraCodigo;

    @Column(name = "carrera_nombre", length = 255)
    private String carreraNombre;

    @Column(name = "version_numero", nullable = false)
    private Integer versionNumero;

    @Column(name = "total_materias", nullable = false)
    private Integer totalMaterias;

    @Column(name = "materias_modificadas", nullable = false)
    private Integer materiasModificadas;

    @Column(name = "snapshot_json", nullable = false, columnDefinition = "TEXT")
    private String snapshotJson;

    @Column(name = "generado_por", length = 150)
    private String generadoPor;

    @Column(name = "fecha_corte", nullable = false)
    private LocalDateTime fechaCorte;

    @PrePersist
    public void prePersist() {
        if (fechaCorte == null) {
            fechaCorte = LocalDateTime.now();
        }
    }
}
