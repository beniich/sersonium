import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GPS_TRACKER_SOLUTIONS,
  filterSolutionsByQuery,
  getSolutionById,
  getSolutionStats,
  getSuggestedVehicleType,
} from './gpsSolutions';
import type { FleetVehicle } from './geoFlotte';

function makeVehicle(overrides: Partial<FleetVehicle> & Pick<FleetVehicle, 'id' | 'type' | 'status'>): FleetVehicle {
  return {
    plate: `PL-${overrides.id}`,
    brand: 'Test',
    model: 'Unit',
    entityId: 'ent-1',
    trackerSerial: `TRK-${overrides.id}`,
    hasCanbus: false,
    lat: 48.8566,
    lng: 2.3522,
    speedKmh: overrides.status === 'moving' ? 50 : 0,
    headingDeg: 0,
    ignitionOn: overrides.status === 'moving' || overrides.status === 'idle',
    fuelPct: 80,
    consumptionL100: 6,
    odometerKm: 1000,
    batteryPct: 95,
    driverId: null,
    iButtonSerial: null,
    lockStatus: 'unlocked',
    insuranceDueDate: '2027-01-01',
    inspectionDueDate: '2027-01-01',
    nextOilChangeKm: 15000,
    circulationPermitDueDate: '2027-01-01',
    lastPingAt: new Date().toISOString(),
    routeOriginLat: 48.8566,
    routeOriginLng: 2.3522,
    routeTargetLat: 48.8666,
    routeTargetLng: 2.3622,
    routePhase: 0.25,
    ...overrides,
  };
}

describe('GPS tracker solutions catalog', () => {
  it('defines all six requested MiCODUS-style categories in English', () => {
    assert.equal(GPS_TRACKER_SOLUTIONS.length, 6);
    const ids = GPS_TRACKER_SOLUTIONS.map((s) => s.id);
    assert.deepEqual(ids, ['car', 'truck', 'motorcycle', 'kids', 'pet', 'other']);
    for (const s of GPS_TRACKER_SOLUTIONS) {
      assert.ok(s.title.length > 0);
      assert.ok(s.shortDescription.length > 0);
      assert.ok(s.longDescription.length > 80);
      assert.ok(s.keyFeatures.length >= 4);
      assert.ok(s.specs.length >= 4);
      assert.ok(s.alertTypes.length >= 3);
      assert.ok(s.useCases.length >= 3);
    }
  });

  it('retrieves a solution by id and returns null for unknown ids', () => {
    assert.equal(getSolutionById('motorcycle')?.title, 'Motorcycle GPS Tracker');
    assert.equal(getSolutionById('pet')?.defaultVehicleType, 'pet');
    assert.equal(getSolutionById('unknown'), null);
    assert.equal(getSolutionById(null), null);
  });

  it('filters solutions by title, keyword, use case, and hardware example', () => {
    assert.equal(filterSolutionsByQuery(GPS_TRACKER_SOLUTIONS, '').length, 6);
    assert.deepEqual(
      filterSolutionsByQuery(GPS_TRACKER_SOLUTIONS, 'collar').map((s) => s.id),
      ['pet']
    );
    assert.deepEqual(
      filterSolutionsByQuery(GPS_TRACKER_SOLUTIONS, 'canbus').map((s) => s.id),
      ['truck']
    );
    assert.deepEqual(
      filterSolutionsByQuery(GPS_TRACKER_SOLUTIONS, 'sos').map((s) => s.id),
      ['kids']
    );
    assert.deepEqual(
      filterSolutionsByQuery(GPS_TRACKER_SOLUTIONS, 'container').map((s) => s.id),
      ['truck', 'other']
    );
    assert.deepEqual(
      filterSolutionsByQuery(GPS_TRACKER_SOLUTIONS, 'generators').map((s) => s.id),
      ['other']
    );
    assert.equal(filterSolutionsByQuery(GPS_TRACKER_SOLUTIONS, 'zzzz-none').length, 0);
  });

  it('aggregates live fleet counts accurately per solution category', () => {
    const vehicles: FleetVehicle[] = [
      makeVehicle({ id: '1', type: 'berline', status: 'moving' }),
      makeVehicle({ id: '2', type: '4x4', status: 'idle' }),
      makeVehicle({ id: '3', type: 'fourgonnette', status: 'offline' }),
      makeVehicle({ id: '4', type: 'camion', status: 'moving' }),
      makeVehicle({ id: '5', type: 'fourgon', status: 'stopped' }),
      makeVehicle({ id: '6', type: 'moto', status: 'moving' }),
    ];

    const car = getSolutionById('car')!;
    assert.deepEqual(getSolutionStats(car, vehicles), {
      totalUnits: 3,
      movingUnits: 1,
      stoppedOrIdleUnits: 1,
      offlineUnits: 1,
    });

    const truck = getSolutionById('truck')!;
    assert.deepEqual(getSolutionStats(truck, vehicles), {
      totalUnits: 2,
      movingUnits: 1,
      stoppedOrIdleUnits: 1,
      offlineUnits: 0,
    });

    const kids = getSolutionById('kids')!;
    assert.deepEqual(getSolutionStats(kids, vehicles), {
      totalUnits: 0,
      movingUnits: 0,
      stoppedOrIdleUnits: 0,
      offlineUnits: 0,
    });
  });

  it('picks an existing mapped vehicle type when filtering the live map', () => {
    const vehicles: FleetVehicle[] = [
      makeVehicle({ id: '1', type: '4x4', status: 'moving' }),
    ];
    const car = getSolutionById('car')!;
    assert.equal(getSuggestedVehicleType(car, vehicles), '4x4');

    const pet = getSolutionById('pet')!;
    assert.equal(getSuggestedVehicleType(pet, vehicles), 'pet');
  });
});
