package com.xpertiflow.evaluaciones.api.dto.sincronizacion;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

import java.util.List;

@Data
public class MigrarPracticosATeoricoRequestDto {
    @NotBlank(message = "El rol teórico destino es obligatorio")
    private String rolTeoricoId;
    private List<String> rolPracticoIds;
    private Boolean sobrescribirExistentes;
    private List<String> codigosEstudiantesPermitidos;
}
