package com.xpertiflow.evaluaciones.api.dto.gateway;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ResearchSecondInstanceRegisterInputDto {

    private UUID syllabusCourseId;
    private List<StudentOldCodeScoreInputDto> students;
}
