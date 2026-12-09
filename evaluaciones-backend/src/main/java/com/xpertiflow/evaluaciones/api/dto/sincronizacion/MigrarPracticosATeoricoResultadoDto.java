package com.xpertiflow.evaluaciones.api.dto.sincronizacion;

import lombok.Builder;
import lombok.Data;

import java.util.List;

@Data
@Builder
public class MigrarPracticosATeoricoResultadoDto {
    private String rolTeoricoId;
    private String grupoTeorico;
    private int migrados;
    private int omitidos;
    private List<String> errores;
    private List<String> detalles;
}
