package com.xpertiflow.evaluaciones.domain.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "sea_reprogramaciones_programadas")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ReprogramacionProgramada {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "rol_examen_id", length = 64, nullable = false)
    private String rolExamenId;

    @Column(name = "fecha_reprogramada", nullable = false)
    private LocalDate fechaReprogramada;

    @Column(name = "horario", length = 50, nullable = false)
    private String horario;

    @Column(name = "aula", length = 50)
    private String aula;

    @Column(name = "observacion", length = 500)
    private String observacion;

    @Builder.Default
    @Column(name = "estado", length = 30, nullable = false)
    private String estado = "PROGRAMADO";

    @Column(name = "programado_por", length = 100, nullable = false)
    private String programadoPor;

    @Column(name = "job_generacion_id", length = 100)
    private String jobGeneracionId;

    @Builder.Default
    @OneToMany(mappedBy = "reprogramacion", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("id ASC")
    private List<ReprogramacionEstudiante> estudiantes = new ArrayList<>();

    @CreationTimestamp
    @Column(name = "creado_en", nullable = false, updatable = false)
    private LocalDateTime creadoEn;

    @UpdateTimestamp
    @Column(name = "actualizado_en", nullable = false)
    private LocalDateTime actualizadoEn;
}
