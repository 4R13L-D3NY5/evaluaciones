package com.xpertiflow.evaluaciones.api.dto.gateway;

import lombok.Data;

import java.time.LocalDate;

@Data
public class StudentItemDto {

    private String studentCode;
    private String fullName;
    private String courseState;
    private String groupId;
    private String syllabusCourseId;
    private java.time.OffsetDateTime enrollCreatedAt;
    private java.time.OffsetDateTime enrollUpdatedAt;
    private Integer paidInstallments;
    private Integer totalInstallments;
    private FinancialAuthorizationDto financialAuthorization;
    private Boolean secondInstance;

    @Data
    public static class FinancialAuthorizationDto {
        private String studentCode;
        private String studentName;
        private String validFrom;
        private String validTo;
        private String reason;
        private String reasonDescription;
        private Boolean approved;
    }

    public boolean tieneAutorizacionFinancieraVigente(LocalDate fechaReferencia) {
        if (financialAuthorization == null || !Boolean.TRUE.equals(financialAuthorization.getApproved())) {
            return false;
        }
        LocalDate ref = fechaReferencia != null ? fechaReferencia : LocalDate.now();
        LocalDate desde = parseFechaSegura(financialAuthorization.getValidFrom());
        LocalDate hasta = parseFechaSegura(financialAuthorization.getValidTo());
        if (desde != null && ref.isBefore(desde)) {
            return false;
        }
        if (hasta != null && ref.isAfter(hasta)) {
            return false;
        }
        return true;
    }

    public boolean estaHabilitadoParaCuota(int cuotaRequerida, LocalDate fechaReferencia) {
        int paid = paidInstallments != null ? paidInstallments : 0;
        if (cuotaRequerida <= 0 || paid >= cuotaRequerida) {
            return true;
        }
        return tieneAutorizacionFinancieraVigente(fechaReferencia);
    }

    private static LocalDate parseFechaSegura(String fecha) {
        if (fecha == null || fecha.isBlank()) {
            return null;
        }
        try {
            return LocalDate.parse(fecha.trim().substring(0, Math.min(10, fecha.trim().length())));
        } catch (Exception ignored) {
            return null;
        }
    }
}
