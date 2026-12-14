package com.xpertiflow.evaluaciones.api.dto.backup;

import java.util.List;

public record DumpPartsResponseDto(
        String backupId,
        long totalBytes,
        long partSizeBytes,
        int totalParts,
        List<DumpPartInfoDto> parts
) {}
