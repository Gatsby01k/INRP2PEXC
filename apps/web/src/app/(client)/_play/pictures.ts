import ball from './sprites/ball.webp';
import type { Pictures } from './engine.ts';
import type { KitId } from './kits.ts';
import indiaHello from './sprites/india/hello.webp';
import indiaReady from './sprites/india/ready.webp';
import indiaSwing from './sprites/india/swing.webp';
import indiaSix from './sprites/india/six.webp';
import indiaFour from './sprites/india/four.webp';
import indiaOut from './sprites/india/out.webp';
import indiaFire from './sprites/india/fire.webp';
import indiaTon from './sprites/india/ton.webp';
import indiaLeave from './sprites/india/leave.webp';
import indiaShock from './sprites/india/shock.webp';
import mumbaiHello from './sprites/mumbai/hello.webp';
import mumbaiReady from './sprites/mumbai/ready.webp';
import mumbaiSwing from './sprites/mumbai/swing.webp';
import mumbaiSix from './sprites/mumbai/six.webp';
import mumbaiFour from './sprites/mumbai/four.webp';
import mumbaiOut from './sprites/mumbai/out.webp';
import mumbaiFire from './sprites/mumbai/fire.webp';
import mumbaiTon from './sprites/mumbai/ton.webp';
import mumbaiLeave from './sprites/mumbai/leave.webp';
import mumbaiShock from './sprites/mumbai/shock.webp';
import chennaiHello from './sprites/chennai/hello.webp';
import chennaiReady from './sprites/chennai/ready.webp';
import chennaiSwing from './sprites/chennai/swing.webp';
import chennaiSix from './sprites/chennai/six.webp';
import chennaiFour from './sprites/chennai/four.webp';
import chennaiOut from './sprites/chennai/out.webp';
import chennaiFire from './sprites/chennai/fire.webp';
import chennaiTon from './sprites/chennai/ton.webp';
import chennaiLeave from './sprites/chennai/leave.webp';
import chennaiShock from './sprites/chennai/shock.webp';
import bengaluruHello from './sprites/bengaluru/hello.webp';
import bengaluruReady from './sprites/bengaluru/ready.webp';
import bengaluruSwing from './sprites/bengaluru/swing.webp';
import bengaluruSix from './sprites/bengaluru/six.webp';
import bengaluruFour from './sprites/bengaluru/four.webp';
import bengaluruOut from './sprites/bengaluru/out.webp';
import bengaluruFire from './sprites/bengaluru/fire.webp';
import bengaluruTon from './sprites/bengaluru/ton.webp';
import bengaluruLeave from './sprites/bengaluru/leave.webp';
import bengaluruShock from './sprites/bengaluru/shock.webp';
import kolkataHello from './sprites/kolkata/hello.webp';
import kolkataReady from './sprites/kolkata/ready.webp';
import kolkataSwing from './sprites/kolkata/swing.webp';
import kolkataSix from './sprites/kolkata/six.webp';
import kolkataFour from './sprites/kolkata/four.webp';
import kolkataOut from './sprites/kolkata/out.webp';
import kolkataFire from './sprites/kolkata/fire.webp';
import kolkataTon from './sprites/kolkata/ton.webp';
import kolkataLeave from './sprites/kolkata/leave.webp';
import kolkataShock from './sprites/kolkata/shock.webp';
import delhiHello from './sprites/delhi/hello.webp';
import delhiReady from './sprites/delhi/ready.webp';
import delhiSwing from './sprites/delhi/swing.webp';
import delhiSix from './sprites/delhi/six.webp';
import delhiFour from './sprites/delhi/four.webp';
import delhiOut from './sprites/delhi/out.webp';
import delhiFire from './sprites/delhi/fire.webp';
import delhiTon from './sprites/delhi/ton.webp';
import delhiLeave from './sprites/delhi/leave.webp';
import delhiShock from './sprites/delhi/shock.webp';
import hyderabadHello from './sprites/hyderabad/hello.webp';
import hyderabadReady from './sprites/hyderabad/ready.webp';
import hyderabadSwing from './sprites/hyderabad/swing.webp';
import hyderabadSix from './sprites/hyderabad/six.webp';
import hyderabadFour from './sprites/hyderabad/four.webp';
import hyderabadOut from './sprites/hyderabad/out.webp';
import hyderabadFire from './sprites/hyderabad/fire.webp';
import hyderabadTon from './sprites/hyderabad/ton.webp';
import hyderabadLeave from './sprites/hyderabad/leave.webp';
import hyderabadShock from './sprites/hyderabad/shock.webp';
import punjabHello from './sprites/punjab/hello.webp';
import punjabReady from './sprites/punjab/ready.webp';
import punjabSwing from './sprites/punjab/swing.webp';
import punjabSix from './sprites/punjab/six.webp';
import punjabFour from './sprites/punjab/four.webp';
import punjabOut from './sprites/punjab/out.webp';
import punjabFire from './sprites/punjab/fire.webp';
import punjabTon from './sprites/punjab/ton.webp';
import punjabLeave from './sprites/punjab/leave.webp';
import punjabShock from './sprites/punjab/shock.webp';
import rajasthanHello from './sprites/rajasthan/hello.webp';
import rajasthanReady from './sprites/rajasthan/ready.webp';
import rajasthanSwing from './sprites/rajasthan/swing.webp';
import rajasthanSix from './sprites/rajasthan/six.webp';
import rajasthanFour from './sprites/rajasthan/four.webp';
import rajasthanOut from './sprites/rajasthan/out.webp';
import rajasthanFire from './sprites/rajasthan/fire.webp';
import rajasthanTon from './sprites/rajasthan/ton.webp';
import rajasthanLeave from './sprites/rajasthan/leave.webp';
import rajasthanShock from './sprites/rajasthan/shock.webp';
import gujaratHello from './sprites/gujarat/hello.webp';
import gujaratReady from './sprites/gujarat/ready.webp';
import gujaratSwing from './sprites/gujarat/swing.webp';
import gujaratSix from './sprites/gujarat/six.webp';
import gujaratFour from './sprites/gujarat/four.webp';
import gujaratOut from './sprites/gujarat/out.webp';
import gujaratFire from './sprites/gujarat/fire.webp';
import gujaratTon from './sprites/gujarat/ton.webp';
import gujaratLeave from './sprites/gujarat/leave.webp';
import gujaratShock from './sprites/gujarat/shock.webp';
import lucknowHello from './sprites/lucknow/hello.webp';
import lucknowReady from './sprites/lucknow/ready.webp';
import lucknowSwing from './sprites/lucknow/swing.webp';
import lucknowSix from './sprites/lucknow/six.webp';
import lucknowFour from './sprites/lucknow/four.webp';
import lucknowOut from './sprites/lucknow/out.webp';
import lucknowFire from './sprites/lucknow/fire.webp';
import lucknowTon from './sprites/lucknow/ton.webp';
import lucknowLeave from './sprites/lucknow/leave.webp';
import lucknowShock from './sprites/lucknow/shock.webp';
import sriLankaHello from './sprites/sri-lanka/hello.webp';
import sriLankaReady from './sprites/sri-lanka/ready.webp';
import sriLankaSwing from './sprites/sri-lanka/swing.webp';
import sriLankaSix from './sprites/sri-lanka/six.webp';
import sriLankaFour from './sprites/sri-lanka/four.webp';
import sriLankaOut from './sprites/sri-lanka/out.webp';
import sriLankaFire from './sprites/sri-lanka/fire.webp';
import sriLankaTon from './sprites/sri-lanka/ton.webp';
import sriLankaLeave from './sprites/sri-lanka/leave.webp';
import sriLankaShock from './sprites/sri-lanka/shock.webp';
import zimbabweHello from './sprites/zimbabwe/hello.webp';
import zimbabweReady from './sprites/zimbabwe/ready.webp';
import zimbabweSwing from './sprites/zimbabwe/swing.webp';
import zimbabweSix from './sprites/zimbabwe/six.webp';
import zimbabweFour from './sprites/zimbabwe/four.webp';
import zimbabweOut from './sprites/zimbabwe/out.webp';
import zimbabweFire from './sprites/zimbabwe/fire.webp';
import zimbabweTon from './sprites/zimbabwe/ton.webp';
import zimbabweLeave from './sprites/zimbabwe/leave.webp';
import zimbabweShock from './sprites/zimbabwe/shock.webp';
import australiaHello from './sprites/australia/hello.webp';
import australiaReady from './sprites/australia/ready.webp';
import australiaSwing from './sprites/australia/swing.webp';
import australiaSix from './sprites/australia/six.webp';
import australiaFour from './sprites/australia/four.webp';
import australiaOut from './sprites/australia/out.webp';
import australiaFire from './sprites/australia/fire.webp';
import australiaTon from './sprites/australia/ton.webp';
import australiaLeave from './sprites/australia/leave.webp';
import australiaShock from './sprites/australia/shock.webp';

/**
 * The game's pictures: Bhai's own figure in each side's kit — India, the ten cities and the sides India plays this
 * season — one frame a pose, and the white match ball, all from `pnpm robot:batting`. They are addresses only — nothing
 * is fetched until a game is opened, and then only the frames of the side the batter picked.
 */
const frames = (f: Pictures['poses']): Pictures => ({ poses: f, ball: ball.src, ballFill: 1.24 });

export const PICTURES: Readonly<Record<KitId, Pictures>> = {
  india: frames({ hello: indiaHello.src, ready: indiaReady.src, swing: indiaSwing.src, six: indiaSix.src, four: indiaFour.src, out: indiaOut.src, fire: indiaFire.src, ton: indiaTon.src, leave: indiaLeave.src, shock: indiaShock.src }),
  mumbai: frames({ hello: mumbaiHello.src, ready: mumbaiReady.src, swing: mumbaiSwing.src, six: mumbaiSix.src, four: mumbaiFour.src, out: mumbaiOut.src, fire: mumbaiFire.src, ton: mumbaiTon.src, leave: mumbaiLeave.src, shock: mumbaiShock.src }),
  chennai: frames({ hello: chennaiHello.src, ready: chennaiReady.src, swing: chennaiSwing.src, six: chennaiSix.src, four: chennaiFour.src, out: chennaiOut.src, fire: chennaiFire.src, ton: chennaiTon.src, leave: chennaiLeave.src, shock: chennaiShock.src }),
  bengaluru: frames({ hello: bengaluruHello.src, ready: bengaluruReady.src, swing: bengaluruSwing.src, six: bengaluruSix.src, four: bengaluruFour.src, out: bengaluruOut.src, fire: bengaluruFire.src, ton: bengaluruTon.src, leave: bengaluruLeave.src, shock: bengaluruShock.src }),
  kolkata: frames({ hello: kolkataHello.src, ready: kolkataReady.src, swing: kolkataSwing.src, six: kolkataSix.src, four: kolkataFour.src, out: kolkataOut.src, fire: kolkataFire.src, ton: kolkataTon.src, leave: kolkataLeave.src, shock: kolkataShock.src }),
  delhi: frames({ hello: delhiHello.src, ready: delhiReady.src, swing: delhiSwing.src, six: delhiSix.src, four: delhiFour.src, out: delhiOut.src, fire: delhiFire.src, ton: delhiTon.src, leave: delhiLeave.src, shock: delhiShock.src }),
  hyderabad: frames({ hello: hyderabadHello.src, ready: hyderabadReady.src, swing: hyderabadSwing.src, six: hyderabadSix.src, four: hyderabadFour.src, out: hyderabadOut.src, fire: hyderabadFire.src, ton: hyderabadTon.src, leave: hyderabadLeave.src, shock: hyderabadShock.src }),
  punjab: frames({ hello: punjabHello.src, ready: punjabReady.src, swing: punjabSwing.src, six: punjabSix.src, four: punjabFour.src, out: punjabOut.src, fire: punjabFire.src, ton: punjabTon.src, leave: punjabLeave.src, shock: punjabShock.src }),
  rajasthan: frames({ hello: rajasthanHello.src, ready: rajasthanReady.src, swing: rajasthanSwing.src, six: rajasthanSix.src, four: rajasthanFour.src, out: rajasthanOut.src, fire: rajasthanFire.src, ton: rajasthanTon.src, leave: rajasthanLeave.src, shock: rajasthanShock.src }),
  gujarat: frames({ hello: gujaratHello.src, ready: gujaratReady.src, swing: gujaratSwing.src, six: gujaratSix.src, four: gujaratFour.src, out: gujaratOut.src, fire: gujaratFire.src, ton: gujaratTon.src, leave: gujaratLeave.src, shock: gujaratShock.src }),
  lucknow: frames({ hello: lucknowHello.src, ready: lucknowReady.src, swing: lucknowSwing.src, six: lucknowSix.src, four: lucknowFour.src, out: lucknowOut.src, fire: lucknowFire.src, ton: lucknowTon.src, leave: lucknowLeave.src, shock: lucknowShock.src }),
  'sri-lanka': frames({ hello: sriLankaHello.src, ready: sriLankaReady.src, swing: sriLankaSwing.src, six: sriLankaSix.src, four: sriLankaFour.src, out: sriLankaOut.src, fire: sriLankaFire.src, ton: sriLankaTon.src, leave: sriLankaLeave.src, shock: sriLankaShock.src }),
  zimbabwe: frames({ hello: zimbabweHello.src, ready: zimbabweReady.src, swing: zimbabweSwing.src, six: zimbabweSix.src, four: zimbabweFour.src, out: zimbabweOut.src, fire: zimbabweFire.src, ton: zimbabweTon.src, leave: zimbabweLeave.src, shock: zimbabweShock.src }),
  australia: frames({ hello: australiaHello.src, ready: australiaReady.src, swing: australiaSwing.src, six: australiaSix.src, four: australiaFour.src, out: australiaOut.src, fire: australiaFire.src, ton: australiaTon.src, leave: australiaLeave.src, shock: australiaShock.src }),
};
