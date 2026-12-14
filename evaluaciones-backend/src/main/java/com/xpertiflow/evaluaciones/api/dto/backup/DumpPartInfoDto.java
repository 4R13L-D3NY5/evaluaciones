package com.xpertiflow.evaluaciones.api.dto.backup;

public record DumpPartInfoDto(
        int partNumber,
        long startByte,
        long endByte,
        long sizeBytes,
        String filename
) {}
