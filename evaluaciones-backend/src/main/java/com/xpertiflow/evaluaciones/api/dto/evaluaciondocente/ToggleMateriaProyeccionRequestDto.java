package com.xpertiflow.evaluaciones.api.dto.evaluaciondocente;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ToggleMateriaProyeccionRequestDto {

    @NotBlank(message = "La gestión es obligatoria")
    private String gestion;

    @NotBlank(message = "El código de sede es obligatorio")
    private String sedeCodigo;

    @NotBlank(message = "El código de carrera es obligatorio")
    private String carreraCodigo;

    @NotBlank(message = "El código de materia es obligatorio")
    private String materiaCodigo;

    private String grupoCodigo;

    private String materiaNombre;

    @NotNull(message = "El estado habilitada es obligatorio")
    private Boolean habilitada;
}
