package com.xpertiflow.evaluaciones.api.dto.banco;

import lombok.Data;

import java.util.List;

@Data
public class ReparacionBancosRequestDto {
    private List<String> bancoIds;
}
