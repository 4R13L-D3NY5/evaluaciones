package com.xpertiflow.evaluaciones.api.dto.banco;

import lombok.Builder;
import lombok.Data;

import java.util.List;

@Data
@Builder
public class DiagnosticoBancosResponseDto {
    private int totalEscaneados;
    private int totalAfectados;
    private int totalRecuperables;
    private List<DiagnosticoBancoItemDto> items;
}
