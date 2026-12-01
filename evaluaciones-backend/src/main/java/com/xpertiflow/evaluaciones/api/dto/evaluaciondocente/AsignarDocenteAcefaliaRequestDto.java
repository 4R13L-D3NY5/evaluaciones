package com.xpertiflow.evaluaciones.api.dto.evaluaciondocente;

import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AsignarDocenteAcefaliaRequestDto {

    @NotBlank(message = "La gestión es obligatoria")
    private String gestion;

    @NotBlank(message = "El código de sede es obligatorio")
    private String sedeCodigo;

    @NotBlank(message = "El código de carrera es obligatorio")
    private String carreraCodigo;

    @NotBlank(message = "El código de materia es obligatorio")
    private String materiaCodigo;

    @NotBlank(message = "El nombre de materia es obligatorio")
    private String materiaNombre;

    private Integer semestre;
    private String syllabusCourseId;

    @NotBlank(message = "El código de grupo es obligatorio (ej. TA-01)")
    private String grupoCodigo;

    private String tipoGrupo; // TA, PA, PS, etc.
    private Boolean esGrupoNuevo;

    private String docenteCi;

    private String docenteNombre;

    // Campos opcionales para reasignación de materia al docente (arrastrando puntaje)
    private Boolean esReasignacionMateria;
    private String origenMateriaCodigo;
    private String origenMateriaNombre;
    private String origenGrupoCodigo;
    private java.math.BigDecimal notaDirectorArrastrada;
    private java.math.BigDecimal notaEstudiantesArrastrada;
    private java.math.BigDecimal notaFinalArrastrada;
    private String estadoRatificacionArrastrado;
}
