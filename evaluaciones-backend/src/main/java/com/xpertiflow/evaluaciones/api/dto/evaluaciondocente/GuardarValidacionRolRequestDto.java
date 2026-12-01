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
public class GuardarValidacionRolRequestDto {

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

    private String grupoCodigo;
    private String docenteCi;
    private String docenteNombre;

    @NotBlank(message = "El nivel de rol es obligatorio (DIRECTOR_CARRERA, DIRECTOR_ACADEMICO, VICERRECTOR_INSTITUCIONAL)")
    private String nivelRol;

    @NotBlank(message = "El estado es obligatorio (VALIDADO u OBSERVADO)")
    private String estado;

    private String observacion;
}
