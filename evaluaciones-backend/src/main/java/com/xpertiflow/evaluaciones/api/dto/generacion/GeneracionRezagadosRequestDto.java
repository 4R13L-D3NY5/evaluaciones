package com.xpertiflow.evaluaciones.api.dto.generacion;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import lombok.Data;

import java.util.List;

@Data
public class GeneracionRezagadosRequestDto {

    @NotBlank
    private String rolExamenId;

    private String seaGroupId;

    @NotEmpty
    private List<String> codigosEstudiantes;

    @Min(1)
    @Max(20)
    private Integer cantidadVariantes = 1;

    @Min(1)
    @Max(200)
    private Integer cantidadPreguntas;
}
