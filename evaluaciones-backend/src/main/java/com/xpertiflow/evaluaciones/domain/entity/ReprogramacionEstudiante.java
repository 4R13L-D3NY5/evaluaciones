package com.xpertiflow.evaluaciones.domain.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(name = "sea_reprogramaciones_estudiantes")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ReprogramacionEstudiante {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "reprogramacion_id", nullable = false)
    private ReprogramacionProgramada reprogramacion;

    @Column(name = "codigo_estudiante", length = 30, nullable = false)
    private String codigoEstudiante;

    @Column(name = "nombre_completo", length = 200)
    private String nombreCompleto;

    @Column(name = "motivo", length = 255)
    private String motivo;

    @Builder.Default
    @Column(name = "estado_individual", length = 30, nullable = false)
    private String estadoIndividual = "PROGRAMADO";

    @CreationTimestamp
    @Column(name = "creado_en", nullable = false, updatable = false)
    private LocalDateTime creadoEn;
}
