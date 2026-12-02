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
public class CerrarPeriodoRequestDto {

    @NotBlank(message = "La gestión es obligatoria")
    private String gestion;

    @NotBlank(message = "El código de sede es obligatorio")
    private String sedeCodigo;

    private String carreraCodigo;
}
