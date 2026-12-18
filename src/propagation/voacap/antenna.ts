// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit AntGain.pas (simplified)).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original. See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

/**
 * Antenna gain model, dBi.
 *
 * DVOACAP only implements an isotropic antenna (TIsotropicAntenna) and expects
 * users to subclass TAntennaModel. Here an antenna is simply a function of the
 * azimuth (radians, clockwise from north, of the great-circle path at that end
 * of the circuit), the elevation angle (radians) and the frequency (MHz).
 */
export type AntennaGainFn = (azimuthRad: number, elevationRad: number, freqMHz: number) => number;

/** Isotropic antenna: 0 dBi in every direction. */
export const isotropicAntenna: AntennaGainFn = () => 0;
