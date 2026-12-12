package com.xpertiflow.evaluaciones.api.dto.gateway;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ResearchSecondInstanceRegisterResponseDto {

    private UUID syllabusCourseId;
    private Long oldCode;
    private Boolean completed;
    private String reason;
}
