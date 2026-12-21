package com.xpertiflow.evaluaciones.application;

import com.xpertiflow.evaluaciones.api.dto.sincronizacion.BonificacionEstudianteInputDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.ImportarBonificacionesRequestDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.LoteBonificacionDto;
import com.xpertiflow.evaluaciones.domain.entity.BonificacionEstudiante;
import com.xpertiflow.evaluaciones.domain.entity.LoteBonificacion;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.TipoParcial;
import com.xpertiflow.evaluaciones.domain.repository.BonificacionEstudianteRepository;
import com.xpertiflow.evaluaciones.domain.repository.LoteBonificacionRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BonificacionExamenServiceTest {

    @Mock
    private LoteBonificacionRepository loteRepository;

    @Mock
    private BonificacionEstudianteRepository bonificacionEstudianteRepository;

    @InjectMocks
    private BonificacionExamenService service;

    @Test
    void calculaEquivalenciaSobre100ParaTreintaPorCiento() {
        assertEquals(new BigDecimal("6.6667"),
                BonificacionExamenService.calcularEquivalenciaSobre100(new BigDecimal("2"), new BigDecimal("30")));
        assertEquals(new BigDecimal("16.6667"),
                BonificacionExamenService.calcularEquivalenciaSobre100(new BigDecimal("5"), new BigDecimal("30")));
    }

    @Test
    void importarLoteDeduplicaPorEstudianteMateriaYGrupo() {
        when(loteRepository.save(any(LoteBonificacion.class))).thenAnswer(inv -> {
            LoteBonificacion l = inv.getArgument(0);
            l.setId(42L);
            return l;
        });

        ImportarBonificacionesRequestDto req = ImportarBonificacionesRequestDto.builder()
                .sedeCodigo("CBA")
                .carreraCodigo("CARMED")
                .tipoParcial("FINAL")
                .motivo("Congreso de Epilepsia")
                .puntosPonderados(new BigDecimal("2"))
                .porcentajePonderacionExamen(new BigDecimal("30"))
                .nombreArchivo("congreso.xlsx")
                .estudiantes(List.of(
                        BonificacionEstudianteInputDto.builder()
                                .codigoEstudiante("1201490").materiaCodigo("MED-122").grupo("TA-03").nombreEstudiante("A").build(),
                        BonificacionEstudianteInputDto.builder()
                                .codigoEstudiante("1201490").materiaCodigo("med-122").grupo("ta-03").nombreEstudiante("A dup").build(),
                        BonificacionEstudianteInputDto.builder()
                                .codigoEstudiante("1201431").materiaCodigo("MED-121").grupo("TA-04").nombreEstudiante("B").build()
                ))
                .build();

        LoteBonificacionDto dto = service.importarLote(req, "admin");
        assertEquals(42L, dto.getId());
        assertEquals(2, dto.getTotalEstudiantes());
        assertEquals(1, dto.getDuplicadosOmitidos());
        assertEquals(new BigDecimal("6.6667"), dto.getEquivalenciaSobre100());
    }

    @Test
    void acumulaMultiplesLotesParaMismoEstudianteYAnulaLote() {
        RolExamen rol = new RolExamen();
        rol.setSedeCodigo("GUA");
        rol.setCarreraCodigo("CARMED");
        rol.setMateriaCodigo("MED-121");
        rol.setGrupo("TA-04");
        rol.setTipoParcial(TipoParcial.FINAL);

        LoteBonificacion l1 = LoteBonificacion.builder()
                .id(1L).motivo("Congreso").puntosPonderados(new BigDecimal("2.00"))
                .porcentajePonderacionExamen(new BigDecimal("30.00")).activo(true).build();
        LoteBonificacion l2 = LoteBonificacion.builder()
                .id(2L).motivo("Taller Trauma").puntosPonderados(new BigDecimal("5.00"))
                .porcentajePonderacionExamen(new BigDecimal("30.00")).activo(true).build();

        when(bonificacionEstudianteRepository.findActivasByGrupo("GUA", "CARMED", "MED-121", "TA-04", "FINAL"))
                .thenReturn(List.of(
                        BonificacionEstudiante.builder().lote(l1).codigoEstudiante("1201431").build(),
                        BonificacionEstudiante.builder().lote(l2).codigoEstudiante("1201431").build()
                ));

        Map<String, BonificacionExamenService.BonoAcumulado> bonos = service.obtenerMapaBonosPorRol(rol);
        assertEquals(1, bonos.size());
        var b = bonos.get("1201431");
        assertEquals(new BigDecimal("7.00"), b.puntosPonderados());
        assertEquals(new BigDecimal("23.3334"), b.bonificacionSobre100());
        assertTrue(b.motivos().contains("Congreso"));
        assertTrue(b.motivos().contains("Taller Trauma"));

        when(loteRepository.findById(1L)).thenReturn(Optional.of(l1));
        when(loteRepository.save(any(LoteBonificacion.class))).thenAnswer(inv -> inv.getArgument(0));
        LoteBonificacionDto anulado = service.anularLote(1L, "responsable");
        assertFalse(anulado.getActivo());
        assertEquals("responsable", anulado.getAnuladoPor());
    }
}
