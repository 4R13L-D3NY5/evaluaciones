package com.xpertiflow.evaluaciones.api.dto.banco;

import lombok.Builder;
import lombok.Data;

import java.util.List;

@Data
@Builder
public class ReparacionBancosResponseDto {
    private int reparados;
    private int omitidos;
    private List<String> errores;
    private List<String> detalles;
}
