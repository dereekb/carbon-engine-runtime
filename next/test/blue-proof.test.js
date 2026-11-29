// The fresh Blue readers and writers, step 6: the proof. Real client files whose roots are Carbon classes, each loaded
// through resMan (whose CjsBlackFormat creates its BlackReader by name, so the fresh one when the fresh set is
// installed), then: Black, write, read, write (B1, B2 equal); Red, write, read, write (R1, R2 equal); what R1 reads
// back to Black, write, read, write (B3, B4 equal, and B3 equal to B1); in the fresh pass, Graph, write, read, write
// (G1, G2 equal), what G1 reads back written as Black (B1) and Red (R1), what R1 reads back as Graph (G1), and the
// plan's chain Black, Graph, Red, Graph, Black run as named, so every order of the three formats gives the same output
// (after Graph, zeros compare as one value); and, for every fourth file, with Initialize, the load and R1's read,
// written as Black. The library's readers and writers do the same but Graph, as a second
// opinion, and the fresh YamlReader reads the library's R1 to the library's B3. Each fresh output is then compared with
// the library's (Black byte for byte, Red node by node in order), and fresh B1 with the shipped file, the oracle that
// is not the library: the same records with references resolved, and the same bytes where the members come in the
// same order. A known difference (a library defect, or a registered departure) is a todo naming it, and each stage
// asserts how many files it ran on.
//
// Game files are never committed (org rule): resMan reads the files through tools-core's build resources route
// (`/eve/<build>/resources/`), which fetches what tools-core has not cached; clientResources gives the build, and the
// test skips when tools-core is not running. The sample was picked through tools-core's index by glob, every Nth
// file of each family in sorted order, at most 8 MB (build 3754864).
import assert from "node:assert/strict";
import test from "node:test";
import { isAlias, isMap, isSeq, parseDocument, visit } from "yaml";
import { install } from "../blue/install.js";
import { BlackReader } from "../blue/BlackReader.js";
import { BlackWriter } from "../blue/BlackWriter.js";
import { YamlReader } from "../blue/YamlReader.js";
import { YamlWriter } from "../blue/YamlWriter.js";
import { GraphReader } from "../blue/GraphReader.js";
import { GraphWriter } from "../blue/GraphWriter.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { BlueResMan } from "../../npm/dist/blue/index.js";
import { LOADOBJECT_INIT_FLAG } from "../../npm/dist/global/consts/blue.js";
import { CjsBlackFormat } from "../../npm/dist/blue/formats/black/CjsBlackFormat.js";
import "../../npm/dist/blue/formats/black/BlackWriter.js";
import "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import "../../npm/dist/trinity/index.js";
import "../../npm/dist/sof/index.js";
// Effects hold audio emitters and event curves; interiors are the character layer's Trinity classes.
import "../../npm/dist/audio/index.js";
import "../../npm/dist/character/index.js";
import { Tr2ParticleSystem } from "../../npm/dist/trinity/particle/Tr2ParticleSystem.js";
import { configureResourceManager } from "../../test/support/configuredResMan.js";
import "../../test/support/frameLoop.js";
import { clientResources } from "../../test/support/clientResources.js";

const resources = await clientResources();

// Carbon's cpuMaxParticleCount setting (Tr2ParticleSystem.cpp:21) caps each dynamic particle system's capacity against
// one count over all systems. Library defect: an object's Destruct does not give back the count its systems claimed on
// Initialize, where Carbon's ~Tr2ParticleSystem does (Tr2ParticleSystem.cpp:89-99, 355-378), so over the run's
// Initialize stages the cap is reached and later systems are written with no capacity, the fresh pass's more than the
// library's. The cap is set beyond reach, so both passes initialize each file alike.
Tr2ParticleSystem.cpuMaxParticleCount = Number.MAX_SAFE_INTEGER;

/** The tools-core service, as clientResources finds it. */
const SERVER = process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510";

/** The sample, by family. */
const PATHS = [
  // Ship hulls' effects and parts (278)
  "res:/dx9/model/ship/amarr/battlecruiser/abc3/effects/abc3_ch19_fx_01a.black",
  "res:/dx9/model/ship/amarr/battlecruiser/abc3/effects/abc3_t1_empire_fx.black",
  "res:/dx9/model/ship/amarr/battleship/ab1/effects/ab1_firestorm_fx.black",
  "res:/dx9/model/ship/amarr/battleship/ab1/effects/ab1_t1_khanid_ck_fx.black",
  "res:/dx9/model/ship/amarr/battleship/ab1/effects/ab1_t2_fx.black",
  "res:/dx9/model/ship/amarr/battleship/ab2/effects/ab2_northern_fx_01a.black",
  "res:/dx9/model/ship/amarr/battleship/ab2/effects/ab2_sp23_fx.black",
  "res:/dx9/model/ship/amarr/battleship/ab2/wreck/ab2_t1_wreck_cloud.black",
  "res:/dx9/model/ship/amarr/carrier/aca1/effects/aca1_lavatiger_effect.black",
  "res:/dx9/model/ship/amarr/carrier/aca1/wreck/aca1_t1_wreck_cloud.black",
  "res:/dx9/model/ship/amarr/carrier/aca2/effects/aca2_t1_northern_fx.black",
  "res:/dx9/model/ship/amarr/carrier/aca2/effects/aca2_t2_fx_01a.black",
  "res:/dx9/model/ship/amarr/carrier/aca2/effects/fighters/caldaricarrierfighters_bay_02.black",
  "res:/dx9/model/ship/amarr/carrier/aca2/effects/fighters/ctrl_fightergroup1_01a.black",
  "res:/dx9/model/ship/amarr/carrier/aca2/effects/fighters/gallentecarrierfighters_bay_02.black",
  "res:/dx9/model/ship/amarr/cruiser/ac1/effects/ac1_darkness_fx.black",
  "res:/dx9/model/ship/amarr/cruiser/ac1/effects/ac1_t2b_sp23_fx.black",
  "res:/dx9/model/ship/amarr/cruiser/ac2/effects/ac2_forge_fx.black",
  "res:/dx9/model/ship/amarr/cruiser/ac2/effects/ac2_northern_fx.black",
  "res:/dx9/model/ship/amarr/cruiser/ac2/effects/ac2_t2b_sp23_fx.black",
  "res:/dx9/model/ship/amarr/cruiser/ac3/effects/ac3_defender_fx.black",
  "res:/dx9/model/ship/amarr/cruiser/ac3/effects/ac3_t1_cny_2026_fx.black",
  "res:/dx9/model/ship/amarr/cruiser/ac4/effects/ac04_serenityelectric_fx.black",
  "res:/dx9/model/ship/amarr/cruiser/ac4/effects/ac4_t1_tournament_xxii_fx.black",
  "res:/dx9/model/ship/amarr/cruiser/ac6/effects/ac6_t1_halloween22_fx.black",
  "res:/dx9/model/ship/amarr/destroyer/ade1/effects/ade1_darkness_fx.black",
  "res:/dx9/model/ship/amarr/destroyer/ade1/effects/ade1_fn_winter_2026_fx.black",
  "res:/dx9/model/ship/amarr/destroyer/ade1/effects/ade1_japanese_fx.black",
  "res:/dx9/model/ship/amarr/destroyer/ade1/effects/ade1_t1_lavatiger_fx.black",
  "res:/dx9/model/ship/amarr/destroyer/ade2/effects/ade2_fn_tournament_xxii_fx.black",
  "res:/dx9/model/ship/amarr/destroyer/ade3/effects/ade3_lavatiger_effect.black",
  "res:/dx9/model/ship/amarr/destroyer/ade3/effects/socket_ade3_ch19_fx.black",
  "res:/dx9/model/ship/amarr/dreadnought/adn1/effects/adn1_fn_fx.black",
  "res:/dx9/model/ship/amarr/dreadnought/adn1/effects/adn1_t1_halloween22_fx.black",
  "res:/dx9/model/ship/amarr/dreadnought/adn1/wreck/adn1_t1_wreck_cloud.black",
  "res:/dx9/model/ship/amarr/forceauxillary/afaux1/effects/afaux_bushfire_rfs_fx.black",
  "res:/dx9/model/ship/amarr/freighter/afr1/effects/afr1_t1_mabebu_pattern_fx.black",
  "res:/dx9/model/ship/amarr/frigate/af2/effect/af2_t1_fx_01a.black",
  "res:/dx9/model/ship/amarr/frigate/af2/effect/af2_xxii_fx_01a.black",
  "res:/dx9/model/ship/amarr/frigate/af3/effects/af3_t1_air_academy_fx_01a.black",
  "res:/dx9/model/ship/amarr/frigate/af3/effects/af3_t1_khanid_ck_fx.black",
  "res:/dx9/model/ship/amarr/frigate/af3/effects/af3_t2a_empire_fx.black",
  "res:/dx9/model/ship/amarr/frigate/af3/effects/af3_t2b_lavatiger_fx.black",
  "res:/dx9/model/ship/amarr/frigate/af4/effects/af4_t2a_ccptv_fx.black",
  "res:/dx9/model/ship/amarr/frigate/af5/effects/af5_t2_fx_01a.black",
  "res:/dx9/model/ship/amarr/frigate/af5/effects/af5_t2b_igc_xx_fx.black",
  "res:/dx9/model/ship/amarr/frigate/af6/effects/af6_t1_air_academy_fx_01a.black",
  "res:/dx9/model/ship/amarr/frigate/af6/effects/parenthullcontrollers/academy_air_overlay_spawner.black",
  "res:/dx9/model/ship/amarr/frigate/af7/effect/af7_t1_air_academy_fx_01a.black",
  "res:/dx9/model/ship/amarr/frigate/af7/effect/af7_t1_khanid_ck_fx.black",
  "res:/dx9/model/ship/amarr/frigate/af9/effects/af9_t1_fx_01a.black",
  "res:/dx9/model/ship/amarr/industrial/ai2/effects/ai2_capsuleerday_24_fx.black",
  "res:/dx9/model/ship/amarr/strategiccruiser/asc1/effects/asc1_s1v1_halloween22_fx.black",
  "res:/dx9/model/ship/amarr/strategiccruiser/asc1/effects/asc1_s1v1_police_fx.black",
  "res:/dx9/model/ship/amarr/strategiccruiser/asc1/effects/asc1_t3_ff20_fx_01c.black",
  "res:/dx9/model/ship/amarr/titan/at1/effects/at1_20_t4_fx.black",
  "res:/dx9/model/ship/amarr/titan/at1/effects/at1_t1_fx.black",
  "res:/dx9/model/ship/angel/battlecruiser/angbc1/effects/angbc1_t1_northern_fx.black",
  "res:/dx9/model/ship/angel/battlecruiser/angbc2/effects/angbc2_t1_shadowarc_fx.black",
  "res:/dx9/model/ship/angel/battleship/angb1/effect/angb1_npe_newyear_21_fx.black",
  "res:/dx9/model/ship/angel/battleship/angb1/wreck/angb1_t1_wreck_cloud.black",
  "res:/dx9/model/ship/angel/dreadnought/angdn1/wreck/angdn1_t1_wreck_cloud.black",
  "res:/dx9/model/ship/angel/frigate/angf1/effect/angf1_crisis_fx.black",
  "res:/dx9/model/ship/angel/frigate/angf2/effects/angf2_northern_fx.black",
  "res:/dx9/model/ship/angel/titan/angt1/wreck/ang1_t1_wreck_cloud.black",
  "res:/dx9/model/ship/caldari/battlecruiser/cbc1/effects/cbc1_t2b_sp23_fx_01a.black",
  "res:/dx9/model/ship/caldari/battlecruiser/cbc2/effects/cbc2_firestorm_fx.black",
  "res:/dx9/model/ship/caldari/battlecruiser/cbc2/effects/cbc2_northern_fx.black",
  "res:/dx9/model/ship/caldari/battlecruiser/cbc3/effects/cbc3_fn_winter_2026_fx.black",
  "res:/dx9/model/ship/caldari/battlecruiser/cbc3/effects/cbc3_forge_fx.black",
  "res:/dx9/model/ship/caldari/battleship/cb1/effects/cb1_northern_fx.black",
  "res:/dx9/model/ship/caldari/battleship/cb1/effects/cb1_t2_ff2022_fx.black",
  "res:/dx9/model/ship/caldari/battleship/cb2/effects/cb2_20_t4_fx.black",
  "res:/dx9/model/ship/caldari/battleship/cb2/effects/cb2_luna_23_fx.black",
  "res:/dx9/model/ship/caldari/battleship/cb2/effects/cb2_shadowarc_fx.black",
  "res:/dx9/model/ship/caldari/battleship/cb3/effects/cb3_t1_fanfest_2025_fx.black",
  "res:/dx9/model/ship/caldari/carrier/cca1/effects/cca1_t1_ch19_fx.black",
  "res:/dx9/model/ship/caldari/carrier/cca1/effects/cca1_t1_union_day_25_fx.black",
  "res:/dx9/model/ship/caldari/carrier/cca1/effects/fighters/caldaricarrierfighters_bay_01.black",
  "res:/dx9/model/ship/caldari/carrier/cca1/effects/fighters/minmatarcarrierfighters_bay_02.black",
  "res:/dx9/model/ship/caldari/carrier/cca2/effects/cca2_t1_fx_01a.black",
  "res:/dx9/model/ship/caldari/carrier/cca2/effects/cca2_traffic.black",
  "res:/dx9/model/ship/caldari/cruiser/cc1/effect/cc1_fn_sparclines_fx_01a.black",
  "res:/dx9/model/ship/caldari/cruiser/cc1/effect/cc1_t1_union_day_25_fx.black",
  "res:/dx9/model/ship/caldari/cruiser/cc1/effect/cc1_t2a_fx.black",
  "res:/dx9/model/ship/caldari/cruiser/cc2/effects/cc2_darkness_fx.black",
  "res:/dx9/model/ship/caldari/cruiser/cc2/effects/cc2_t1_blackfriday_2023_fx.black",
  "res:/dx9/model/ship/caldari/cruiser/cc2/effects/cc2_t2b_sparclines_fx_01a.black",
  "res:/dx9/model/ship/caldari/cruiser/cc2/effects/cc2_xeon_fx.black",
  "res:/dx9/model/ship/caldari/cruiser/cc3/effects/cc3_t1_japanese_fx_01a.black",
  "res:/dx9/model/ship/caldari/cruiser/cc3/effects/cc3_t2_empire_fx.black",
  "res:/dx9/model/ship/caldari/cruiser/cc4/effects/cc4_t1_ff20_fx_01a.black",
  "res:/dx9/model/ship/caldari/destroyer/cde1/effects/cde1_darkness_fx.black",
  "res:/dx9/model/ship/caldari/destroyer/cde1/effects/cde1_fn_winter_2026_overlay_fx_skinned.black",
  "res:/dx9/model/ship/caldari/destroyer/cde1/effects/cde1_t1_fx.black",
  "res:/dx9/model/ship/caldari/destroyer/cde1/effects/cde1_t2_police_fx.black",
  "res:/dx9/model/ship/caldari/destroyer/cde2/effects/cde2_fn_union_day_25_fx.black",
  "res:/dx9/model/ship/caldari/destroyer/cde2/effects/cde2_t1_easter_2026_fx.black",
  "res:/dx9/model/ship/caldari/destroyer/cde3/effects/cde3_northern_fx.black",
  "res:/dx9/model/ship/caldari/dreadnought/cdn1/effects/cdn1_fn_fx_01a.black",
  "res:/dx9/model/ship/caldari/dreadnought/cdn1/effects/cdn1_t1_sparclines_fx_01a.black",
  "res:/dx9/model/ship/caldari/fighter/cfb1/cfb1_modeltranslationcurve.black",
  "res:/dx9/model/ship/caldari/fighter/cfi1/cfi1_modeltranslationcurve.black",
  "res:/dx9/model/ship/caldari/forceauxillary/cfaux1/wreck/cfaux1_t1_wreck_cloud.black",
  "res:/dx9/model/ship/caldari/freighter/cfr1/effects/cfr1_t1_sparclines_fx_01a.black",
  "res:/dx9/model/ship/caldari/frigate/cf2/effects/cf2_northern_fx.black",
  "res:/dx9/model/ship/caldari/frigate/cf3/effects/cf3_northern_fx.black",
  "res:/dx9/model/ship/caldari/frigate/cf4/effects/cf4_t1_fx_01a.black",
  "res:/dx9/model/ship/caldari/frigate/cf6/effects/cf6_t1_air_academy_ov.black",
  "res:/dx9/model/ship/caldari/frigate/cf6/effects/cf6_t1_fx_01a.black",
  "res:/dx9/model/ship/caldari/frigate/cf7/effects/cf7_japanese_01a_fx.black",
  "res:/dx9/model/ship/caldari/frigate/cf7/effects/cf7_northern_fx.black",
  "res:/dx9/model/ship/caldari/frigate/cf7/effects/cf7_t1_fx_01a.black",
  "res:/dx9/model/ship/caldari/frigate/cf7/effects/cf7_t2b_fx_01a.black",
  "res:/dx9/model/ship/caldari/industrial/ci1/effects/ci1_capsuleerday_24_fx.black",
  "res:/dx9/model/ship/caldari/industrial/ci1/effects/ci1_t2_northern_fx.black",
  "res:/dx9/model/ship/caldari/industrial/ci2/effect/ci2_t1_fx_01a.black",
  "res:/dx9/model/ship/caldari/industrial/ci2/effect/ci2_t2_sparclines_fx_02a.black",
  "res:/dx9/model/ship/caldari/industrial/ci3/effects/ci3_t1_npc_fx_01a.black",
  "res:/dx9/model/ship/caldari/titan/ct1/effects/ct1_t1_dw_fx_01a.black",
  "res:/dx9/model/ship/concord/battleship/conb1/effects/conb1_t1_luna23_fx.black",
  "res:/dx9/model/ship/concord/cruiser/conc1/effects/conc1_t1_bothunter_fx.black",
  "res:/dx9/model/ship/concord/cruiser/conc1/effects/conc1_xx_fx_01a.black",
  "res:/dx9/model/ship/concord/frigate/conf1/effects/conf1_t1_bothunter_fx.black",
  "res:/dx9/model/ship/dalek/cruiser/dalc1/wreck/dalc1_t1_wreck_cloud.black",
  "res:/dx9/model/ship/dalek/frigate/dalf2/wreck/dalf2_wreck_cloud.black",
  "res:/dx9/model/ship/deathless/battlecruiser/deabc1/effects/deabc1_t1_northern_v2_fx.black",
  "res:/dx9/model/ship/drifter/frigate/drf1_t1/effects/drf1_01_fx.black",
  "res:/dx9/model/ship/gallente/battlecruiser/gbc2/effects/gbc2_igc_xx_fx.black",
  "res:/dx9/model/ship/gallente/battlecruiser/gbc3/effects/gbc3_fn_fx_01a.black",
  "res:/dx9/model/ship/gallente/battlecruiser/gbc3/effects/gbc3_fn_winter_2026_overlay_fx.black",
  "res:/dx9/model/ship/gallente/battleship/gb1/effects/gb1_t1_infestors.black",
  "res:/dx9/model/ship/gallente/battleship/gb1/effects/gb1_t2_sp23_fx.black",
  "res:/dx9/model/ship/gallente/battleship/gb2/effects/gb2_ff20_fx.black",
  "res:/dx9/model/ship/gallente/battleship/gb2/effects/gb2_t1_japanese_fx.black",
  "res:/dx9/model/ship/gallente/battleship/gb2/effects/gca2_t1_pride_gallente_fx.black",
  "res:/dx9/model/ship/gallente/carrier/gca1/effects/gca1_t1_ch19_fx.black",
  "res:/dx9/model/ship/gallente/carrier/gca1/effects/gca1_t1_northern_fx.black",
  "res:/dx9/model/ship/gallente/carrier/gca2/effects/fighters/amarrcarrierfighters_bay_01.black",
  "res:/dx9/model/ship/gallente/carrier/gca2/effects/fighters/amarrcarrierfighters_bay_04.black",
  "res:/dx9/model/ship/gallente/carrier/gca2/effects/fighters/caldaricarrierfighters_bay_03.black",
  "res:/dx9/model/ship/gallente/carrier/gca2/effects/fighters/gallentecarrierfighters_bay_04.black",
  "res:/dx9/model/ship/gallente/carrier/gca2/effects/gca2_t1_fx.black",
  "res:/dx9/model/ship/gallente/carrier/gca2/effects/gca2_t2_spawnmesh_01a.black",
  "res:/dx9/model/ship/gallente/cruiser/gc1/effects/gc1_northern_fx.black",
  "res:/dx9/model/ship/gallente/cruiser/gc2/effects/gc2_bushfire_rfs_fx.black",
  "res:/dx9/model/ship/gallente/cruiser/gc2/effects/gc2_t1_ccptv_fx.black",
  "res:/dx9/model/ship/gallente/cruiser/gc2/effects/gc2_t2_fx.black",
  "res:/dx9/model/ship/gallente/cruiser/gc3/effect/gc3_t1_blackfriday_2023_fx.black",
  "res:/dx9/model/ship/gallente/cruiser/gc4/effects/gc4_ch19_fx.black",
  "res:/dx9/model/ship/gallente/cruiser/gc4/effects/gc4_t1_cny_2025_fx.black",
  "res:/dx9/model/ship/gallente/cruiser/gc4/effects/gc4_t2a_empire_fx.black",
  "res:/dx9/model/ship/gallente/destroyer/gde1/effects/gde1_fn_winter_2026_fx.black",
  "res:/dx9/model/ship/gallente/destroyer/gde1/effects/gde1_japanese_fx.black",
  "res:/dx9/model/ship/gallente/destroyer/gde1/effects/gde1_tx_fx_01a.black",
  "res:/dx9/model/ship/gallente/destroyer/gde2/effects/gde2_t2_empire_fx.black",
  "res:/dx9/model/ship/gallente/destroyer/gde3/effects/socket_gde3_t3_ch19_fx_01a.black",
  "res:/dx9/model/ship/gallente/dreadnought/gdn1/effects/gdn1_t1_fx_01a.black",
  "res:/dx9/model/ship/gallente/dreadnought/gdn1/effects/gdn1_t1_northern_v2_fx.black",
  "res:/dx9/model/ship/gallente/forceauxillary/gfaux1/effects/gfaux1_t1_gallente_pride_fx.black",
  "res:/dx9/model/ship/gallente/forceauxillary/gfaux1/wreck/gfaux1_t1_wreck_cloud.black",
  "res:/dx9/model/ship/gallente/frigate/gf1/effects/gf1_t1_fx_01a.black",
  "res:/dx9/model/ship/gallente/frigate/gf3/effects/gf3_t1_air_academy_ov_skinned.black",
  "res:/dx9/model/ship/gallente/frigate/gf4/effects/gf4_blackfriday_2023_fx.black",
  "res:/dx9/model/ship/gallente/frigate/gf4/effects/gf4_t1_northern_fx.black",
  "res:/dx9/model/ship/gallente/frigate/gf4/effects/gf4_t2a_ccptv_fx.black",
  "res:/dx9/model/ship/gallente/frigate/gf5/effects/gf5_t1_air_academy_ov.black",
  "res:/dx9/model/ship/gallente/frigate/gf5/effects/gf5_t1_capsuleerday_26_fx.black",
  "res:/dx9/model/ship/gallente/frigate/gf6/effects/gf6_t1_fx_01a.black",
  "res:/dx9/model/ship/gallente/industrial/gi1/effects/gi1_capsuleerday_24_fx.black",
  "res:/dx9/model/ship/gallente/industrial/gi3/effects/gi3_t1_pride_gallente_fx.black",
  "res:/dx9/model/ship/gallente/strategiccruiser/gsc1/effects/gsc1_t3skin_fanfest20_fx_01a.black",
  "res:/dx9/model/ship/gallente/titan/gt1/effects/gt1_ch19_fx.black",
  "res:/dx9/model/ship/iconpreview/previewturretship.black",
  "res:/dx9/model/ship/jove/battleship/jb1/effects/jb1_t2_fx.black",
  "res:/dx9/model/ship/jove/capsule/cap1/effects/cap1_blackfriday_2023_fx.black",
  "res:/dx9/model/ship/jove/cruiser/jc1/effects/jc1_t1_fx.black",
  "res:/dx9/model/ship/minmatar/battlecruiser/mbc2/effects/mbc2_firestorm_fx.black",
  "res:/dx9/model/ship/minmatar/battlecruiser/mbc3/effects/mbc3_fn_empire_fx.black",
  "res:/dx9/model/ship/minmatar/battlecruiser/mbc3/effects/mbc3_fn_winter_2026_fx.black",
  "res:/dx9/model/ship/minmatar/battleship/mb1/effects/mb1_firestorm_fx.black",
  "res:/dx9/model/ship/minmatar/battleship/mb1/effects/mb1_t1_cny_2026_fx.black",
  "res:/dx9/model/ship/minmatar/battleship/mb1/infestor/mb1_traffic.black",
  "res:/dx9/model/ship/minmatar/battleship/mb2/effects/mb2_t2_police_fx.black",
  "res:/dx9/model/ship/minmatar/carrier/mca1/effects/mca1_t1_ch19_fx_01a.black",
  "res:/dx9/model/ship/minmatar/carrier/mca1/effects/mca1_t1_shipspawn_fx_01.black",
  "res:/dx9/model/ship/minmatar/carrier/mca1/wreck/mca1_t1_wreck_cloud.black",
  "res:/dx9/model/ship/minmatar/carrier/mca2/effects/fighters/caldaricarrierfighters_bay_03.black",
  "res:/dx9/model/ship/minmatar/carrier/mca2/effects/fighters/gallentecarrierfighters_bay_02.black",
  "res:/dx9/model/ship/minmatar/carrier/mca2/effects/fighters/minmatarcarrierfighters_bay_03.black",
  "res:/dx9/model/ship/minmatar/carrier/mca2/effects/mca2_t1_spawnmesh_01a.black",
  "res:/dx9/model/ship/minmatar/cruiser/mc1/effects/mc1_liberation_day_fx.black",
  "res:/dx9/model/ship/minmatar/cruiser/mc1/effects/mc1_t1_legion_fx.black",
  "res:/dx9/model/ship/minmatar/cruiser/mc1/effects/mc1_t2b_ff20_fx_01a.black",
  "res:/dx9/model/ship/minmatar/cruiser/mc2/effects/mc2_t2a_fx.black",
  "res:/dx9/model/ship/minmatar/cruiser/mc2/effects/mc2_t2c_fx_01b.black",
  "res:/dx9/model/ship/minmatar/cruiser/mc3/effects/mc3_t1_fx_01a.black",
  "res:/dx9/model/ship/minmatar/cruiser/mc4/effects/mc4_bushfire_rfs_fx.black",
  "res:/dx9/model/ship/minmatar/destroyer/mde1/effects/mde1_fn_police_fx.black",
  "res:/dx9/model/ship/minmatar/destroyer/mde1/effects/mde1_japanese_fx.black",
  "res:/dx9/model/ship/minmatar/destroyer/mde1/effects/mde1_permaband_fx.black",
  "res:/dx9/model/ship/minmatar/destroyer/mde2/effects/mde2_firestorm_fx.black",
  "res:/dx9/model/ship/minmatar/destroyer/mde2/effects/mde2_fn_fanfest_2026_fx.black",
  "res:/dx9/model/ship/minmatar/destroyer/mde2/effects/mde2_t2_empire_fx.black",
  "res:/dx9/model/ship/minmatar/dreadnought/mdn1/effects/mdn1_fn_legion_fx.black",
  "res:/dx9/model/ship/minmatar/dreadnought/mdn1/wreck/mdn1_fn_wreck_cloud.black",
  "res:/dx9/model/ship/minmatar/fighter/mfi1/mfi1_modeltranslationcurve.black",
  "res:/dx9/model/ship/minmatar/forceauxillary/mfaux1/wreck/mfaux1_t1_wreck_cloud.black",
  "res:/dx9/model/ship/minmatar/frigate/mf1/effects/mf1_northern_fx.black",
  "res:/dx9/model/ship/minmatar/frigate/mf1/effects/mf1_t2a_fx_01a.black",
  "res:/dx9/model/ship/minmatar/frigate/mf2/effects/mf2_nothern_fx.black",
  "res:/dx9/model/ship/minmatar/frigate/mf2/effects/mf2_t2b_legion_fx.black",
  "res:/dx9/model/ship/minmatar/frigate/mf4/effects/mf4_t1_air_academy_ov.black",
  "res:/dx9/model/ship/minmatar/frigate/mf4/effects/mf4_t1_police_fx.black",
  "res:/dx9/model/ship/minmatar/frigate/mf4/effects/mf4_t2a_fx.black",
  "res:/dx9/model/ship/minmatar/frigate/mf5/effects/mf5_t1_solarflare_fx_01a.black",
  "res:/dx9/model/ship/minmatar/frigate/mf5/effects/mf5_t2a_police_fx.black",
  "res:/dx9/model/ship/minmatar/frigate/mf7/effects/mf7_t1_ewar_response_fx.black",
  "res:/dx9/model/ship/minmatar/industrial/mi2/effects/mi2_t1_mabebu_pattern_fx.black",
  "res:/dx9/model/ship/minmatar/shuttle/ms1/effects/ms1_t1_20_fx.black",
  "res:/dx9/model/ship/minmatar/strategiccruiser/msc1/effects/msc1_s1v3_police_fx.black",
  "res:/dx9/model/ship/minmatar/titan/mt1/effects/mt1_t1_spawnmesh_01a.black",
  "res:/dx9/model/ship/mordu/cruiser/morc1/effects/morc1_t1_igc_xx_fx.black",
  "res:/dx9/model/ship/mordu/cruiser/morc1/effects/morc1_t1_northern_v2_fx.black",
  "res:/dx9/model/ship/ore/barge/oreba1/effects/oreba1_t1_infestors.black",
  "res:/dx9/model/ship/ore/barge/oreba2/effects/oreba2_t1_goldrush_fx.black",
  "res:/dx9/model/ship/ore/barge/oreba3/effects/oreba3_northern_fx.black",
  "res:/dx9/model/ship/ore/barge/oreba3/effects/oreba3_t2_fx.black",
  "res:/dx9/model/ship/ore/barge/oreba3/effects/oreba3_t2_mining_2021_fx.black",
  "res:/dx9/model/ship/ore/battleship/oreb1/effects/oreb1_t1a_mining2021_fx.black",
  "res:/dx9/model/ship/ore/battleship/oreb1/effects/oreb1_t1c_ccptv_fx.black",
  "res:/dx9/model/ship/ore/capital/orecs1/ctrl/ctrl_rorqual_01a.black",
  "res:/dx9/model/ship/ore/capital/orecs1/wreck/effect/orecs_t1_infested.black",
  "res:/dx9/model/ship/ore/destroyer/orede1/effects/orede1_fn_fx.black",
  "res:/dx9/model/ship/ore/destroyer/orede1/effects/orede1_t1_goldrush_fx.black",
  "res:/dx9/model/ship/ore/destroyer/orede1/effects/orede1_t2b_goldrush_fx.black",
  "res:/dx9/model/ship/ore/freighter/orefr1/effects/orefr1_t1_infestors.black",
  "res:/dx9/model/ship/ore/freighter/orefr1/effects/orefr1_upwell_fx.black",
  "res:/dx9/model/ship/ore/frigate/oref1/effects/oref1_t1_air_academy_fx_01a.black",
  "res:/dx9/model/ship/ore/frigate/oref1/effects/oref1_t2b_fx_01a.black",
  "res:/dx9/model/ship/ore/frigate/oref1/effects/oref1_t2c_upwell_fx.black",
  "res:/dx9/model/ship/sansha/battleship/sb1/effects/sb1_t1_2022_tiger.black",
  "res:/dx9/model/ship/sansha/battleship/sb1/wreck/sb1_t1_wreck_cloud.black",
  "res:/dx9/model/ship/sansha/cruiser/sc1/effects/sc1_t1_northern_fx.black",
  "res:/dx9/model/ship/sansha/cruiser/sc1/effects/sc1_t1_snow.black",
  "res:/dx9/model/ship/sansha/frigate/sf1/effects/sf1_t1_shadowarc_fx.black",
  "res:/dx9/model/ship/soct/battlecruiser/soctbc1/effects/soctbc1_japanse_skin_fx_01a.black",
  "res:/dx9/model/ship/soct/destroyer/soctde1/effects/soctde1_20_fx.black",
  "res:/dx9/model/ship/soct/frigate/soctf1/effects/soctf1_capsuleerday_24_fx.black",
  "res:/dx9/model/ship/soct/frigate/soctf2/effects/soctf2_capsuleerday_24_fx.black",
  "res:/dx9/model/ship/soe/battlecruiser/soebc1/effects/soebc1_t1_fx.black",
  "res:/dx9/model/ship/soe/battleship/soeb1/effects/soeb1_t1_ch19_fx.black",
  "res:/dx9/model/ship/soe/battleship/soeb1/effects/soeb1_t1_spawnmesh_01a.black",
  "res:/dx9/model/ship/soe/frigate/soef1/effects/soef1_t1_friendship_fx.black",
  "res:/dx9/model/ship/triglavian/battlecruiser/tgbc01/effects/tgbc01_hunter_fx.black",
  "res:/dx9/model/ship/triglavian/battleship/tgb01/effects/tgb01_beat01_fx.black",
  "res:/dx9/model/ship/triglavian/battleship/tgb01/effects/tgb01_crimsonharvest_2026_fx.black",
  "res:/dx9/model/ship/triglavian/battleship/tgb01/effects/tgb01_t2_crisis_fx.black",
  "res:/dx9/model/ship/triglavian/battleship/tgb01/wreck/effects/tgb01_t1_infected_traffic.black",
  "res:/dx9/model/ship/triglavian/cruiser/tgc01/effects/tgc01_beat02_fx.black",
  "res:/dx9/model/ship/triglavian/cruiser/tgc01/effects/tgc01_t2_crimsonharvest_2026_fx.black",
  "res:/dx9/model/ship/triglavian/cruiser/tgc02/effects/tgc02_capsuleerday_24_fx.black",
  "res:/dx9/model/ship/triglavian/cruiser/tgc02/effects/tgc02_t2_alienteeth_fx.black",
  "res:/dx9/model/ship/triglavian/cruiser/tgc02/effects/tgc02_t2_lightning_fx.black",
  "res:/dx9/model/ship/triglavian/destroyer/tgde01/effects/tgde01_t1_crisis_fx.black",
  "res:/dx9/model/ship/triglavian/destroyer/tgde01/effects/tgde01_t2_crimsonharvest_2026_fx.black",
  "res:/dx9/model/ship/triglavian/destroyer/tgde01/effects/tgde_fx.black",
  "res:/dx9/model/ship/triglavian/dreadnought/tgdn01/wreck/tgdn01_t1_wreck_cloud.black",
  "res:/dx9/model/ship/triglavian/frigate/tgf01/effects/tgf01_t1_crisis_fx.black",
  "res:/dx9/model/ship/triglavian/frigate/tgf01/effects/tgf01_t2_lightning_fx.black",
  "res:/dx9/model/ship/triglavian/industrial/effects/tgi2_fx.black",
  "res:/dx9/model/ship/upwell/cruiser/uwc01/effects/uwc01_t1_capsuleerday_24_fx.black",
  "res:/dx9/model/ship/upwell/cruiser/uwc01/effects/uwc01_t1_northern_fx.black",
  "res:/dx9/model/ship/upwell/freighter/uwfr01/effects/uwfr01_t1_blackfriday_2023_fx.black",
  "res:/dx9/model/ship/upwell/frigate/uwf01/effects/uwf01_northern_fx.black",
  "res:/dx9/model/ship/upwell/industrial/uwi01/effects/uwi01_t1_fx_01a.black",
  "res:/dx9/model/ship/upwell/industrial/uwi01/effects/uwi01_t2_mabebu_pattern_fx.black",
  "res:/dx9/model/ship/upwell/industrial/uwi01/effects/uwi01_t2a_crisis_fx.black",
  // SOF data (242)
  "res:/dx9/model/spaceobjectfactory/factions/amarrbase_air.black",
  "res:/dx9/model/spaceobjectfactory/factions/amarrstory.black",
  "res:/dx9/model/spaceobjectfactory/factions/asteroid_abyssal.black",
  "res:/dx9/model/spaceobjectfactory/factions/beat_07_gallente.black",
  "res:/dx9/model/spaceobjectfactory/factions/blackfriday_caldari_2020.black",
  "res:/dx9/model/spaceobjectfactory/factions/bloodraider_minmatar.black",
  "res:/dx9/model/spaceobjectfactory/factions/buddy.black",
  "res:/dx9/model/spaceobjectfactory/factions/capsuleerday_23_minmatarbase.black",
  "res:/dx9/model/spaceobjectfactory/factions/capsuleerday_24_jove.black",
  "res:/dx9/model/spaceobjectfactory/factions/capsuleerday_26_amarr.black",
  "res:/dx9/model/spaceobjectfactory/factions/clearicicle.black",
  "res:/dx9/model/spaceobjectfactory/factions/concord_gallente.black",
  "res:/dx9/model/spaceobjectfactory/factions/crystal_abyssal.black",
  "res:/dx9/model/spaceobjectfactory/factions/crystal_hemorphite.black",
  "res:/dx9/model/spaceobjectfactory/factions/easter_2026_guristas.black",
  "res:/dx9/model/spaceobjectfactory/factions/erosblossom_angel.black",
  "res:/dx9/model/spaceobjectfactory/factions/fallen_mordu.black",
  "res:/dx9/model/spaceobjectfactory/factions/gallentebase.black",
  "res:/dx9/model/spaceobjectfactory/factions/glacialmass.black",
  "res:/dx9/model/spaceobjectfactory/factions/halloween_19_caldari.black",
  "res:/dx9/model/spaceobjectfactory/factions/halloween_22_bloodraider.black",
  "res:/dx9/model/spaceobjectfactory/factions/holiday_19_ore.black",
  "res:/dx9/model/spaceobjectfactory/factions/holiday_22_angel.black",
  "res:/dx9/model/spaceobjectfactory/factions/ice_krystallos.black",
  "res:/dx9/model/spaceobjectfactory/factions/japan_2020_carthum.black",
  "res:/dx9/model/spaceobjectfactory/factions/krystallos.black",
  "res:/dx9/model/spaceobjectfactory/factions/mabebu_amarr.black",
  "res:/dx9/model/spaceobjectfactory/factions/medium.black",
  "res:/dx9/model/spaceobjectfactory/factions/nautgripur_ore.black",
  "res:/dx9/model/spaceobjectfactory/factions/ore_gneiss.black",
  "res:/dx9/model/spaceobjectfactory/factions/pdiscovery.black",
  "res:/dx9/model/spaceobjectfactory/factions/roguebase.black",
  "res:/dx9/model/spaceobjectfactory/factions/shadowarc_guristas.black",
  "res:/dx9/model/spaceobjectfactory/factions/split_caldari.black",
  "res:/dx9/model/spaceobjectfactory/factions/surface_lava.black",
  "res:/dx9/model/spaceobjectfactory/factions/tg_hunter_ore.black",
  "res:/dx9/model/spaceobjectfactory/factions/tournament-ix.black",
  "res:/dx9/model/spaceobjectfactory/factions/tournament-xxi-forest.black",
  "res:/dx9/model/spaceobjectfactory/factions/triglavianstorm.black",
  "res:/dx9/model/spaceobjectfactory/factions/upwell-refinery.black",
  "res:/dx9/model/spaceobjectfactory/factions/valkyrieamarr.black",
  "res:/dx9/model/spaceobjectfactory/factions/viziam.black",
  "res:/dx9/model/spaceobjectfactory/generic.black",
  "res:/dx9/model/spaceobjectfactory/hulls/abs1_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/ac3_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/act1_t1a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/af4_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/airh1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/ama_structure_m_05a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/amh_s_01a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/angf7_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/ao1l_t1_wreck.black",
  "res:/dx9/model/spaceobjectfactory/hulls/as2_l_01_ext.black",
  "res:/dx9/model/spaceobjectfactory/hulls/as2_s_06_ext.black",
  "res:/dx9/model/spaceobjectfactory/hulls/as3_m_04.black",
  "res:/dx9/model/spaceobjectfactory/hulls/as4_l_09.black",
  "res:/dx9/model/spaceobjectfactory/hulls/as4_s_03.black",
  "res:/dx9/model/spaceobjectfactory/hulls/asc1_t3_s1v3.black",
  "res:/dx9/model/spaceobjectfactory/hulls/asd1_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/cal_connection_04a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/cal_connection_05b.black",
  "res:/dx9/model/spaceobjectfactory/hulls/cb2_xii.black",
  "res:/dx9/model/spaceobjectfactory/hulls/cconhack01.black",
  "res:/dx9/model/spaceobjectfactory/hulls/cde3_xxi.black",
  "res:/dx9/model/spaceobjectfactory/hulls/cf1_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/ci1_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/cl1_t1_vul_inactive_state.black",
  "res:/dx9/model/spaceobjectfactory/hulls/co1l_t1_invul_state.black",
  "res:/dx9/model/spaceobjectfactory/hulls/conral.black",
  "res:/dx9/model/spaceobjectfactory/hulls/crystal_01_m_v4a_whitebrown.black",
  "res:/dx9/model/spaceobjectfactory/hulls/crystal_02_m_v2a_orangewhite.black",
  "res:/dx9/model/spaceobjectfactory/hulls/crystal_02_s_v4a_orangewhite.black",
  "res:/dx9/model/spaceobjectfactory/hulls/cs2_wreck.black",
  "res:/dx9/model/spaceobjectfactory/hulls/csc1_t3_s1v1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/ct1_t1_wreck.black",
  "res:/dx9/model/spaceobjectfactory/hulls/dalde_07.black",
  "res:/dx9/model/spaceobjectfactory/hulls/dgm3.black",
  "res:/dx9/model/spaceobjectfactory/hulls/gal_connection_05a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/gal_structure_m_02a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/gbs3_wreck.black",
  "res:/dx9/model/spaceobjectfactory/hulls/gc4_t2a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/gda02.black",
  "res:/dx9/model/spaceobjectfactory/hulls/gen_sca_m_05a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/gf3_t2.black",
  "res:/dx9/model/spaceobjectfactory/hulls/ghg.black",
  "res:/dx9/model/spaceobjectfactory/hulls/glap01_wreck.black",
  "res:/dx9/model/spaceobjectfactory/hulls/gs6_wreck.black",
  "res:/dx9/model/spaceobjectfactory/hulls/gsc1_t3_s2v3.black",
  "res:/dx9/model/spaceobjectfactory/hulls/gvg.black",
  "res:/dx9/model/spaceobjectfactory/hulls/ice_01_l_v2a_tealwhite.black",
  "res:/dx9/model/spaceobjectfactory/hulls/jb1_t1_wreck.black",
  "res:/dx9/model/spaceobjectfactory/hulls/js2_wreck_03.black",
  "res:/dx9/model/spaceobjectfactory/hulls/js4_tech_ext2.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mairblo_xl_02a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mairdo_s_03a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mairpi_m_04a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mairpr_m_09a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mairwa_l_01a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mairwa_l_02a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mbc3_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mca2_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mcado_xl_01a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mcapr_l_06a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mcapr_l_17a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mcapr_xl_06a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mcawa_xl_08b.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mcd01.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mdeex_m_01a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mdeex_m_25a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mdeha03_assembly_m_01b.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mdepltu_s_07b.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mdepr_m_01a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mdetu_assembly_02a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mdetu_s_05a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mdetu_s_06a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mf8_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mi2_t2b.black",
  "res:/dx9/model/spaceobjectfactory/hulls/min_connection_04a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mjspr_m_02a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mmi_library.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mmipr_l_17b.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mmipr_s_07b.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mmipr_s_07c.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mmiwa_xl_09a.black",
  "res:/dx9/model/spaceobjectfactory/hulls/morf1_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/ms5_wreck.black",
  "res:/dx9/model/spaceobjectfactory/hulls/mti_03.black",
  "res:/dx9/model/spaceobjectfactory/hulls/oreba1_t2.black",
  "res:/dx9/model/spaceobjectfactory/hulls/placeholder_2000m.black",
  "res:/dx9/model/spaceobjectfactory/hulls/rdl2_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/rdl2_t1_small.black",
  "res:/dx9/model/spaceobjectfactory/hulls/refm1_t1_wreck.black",
  "res:/dx9/model/spaceobjectfactory/hulls/rf3.black",
  "res:/dx9/model/spaceobjectfactory/hulls/rock_01_s_v1a_whiteyellow.black",
  "res:/dx9/model/spaceobjectfactory/hulls/rock_02_l_v2a_brownblue.black",
  "res:/dx9/model/spaceobjectfactory/hulls/rock_04_cv3.black",
  "res:/dx9/model/spaceobjectfactory/hulls/rock_05v07.black",
  "res:/dx9/model/spaceobjectfactory/hulls/sc1_xiii.black",
  "res:/dx9/model/spaceobjectfactory/hulls/sh01_cr_lvl2.black",
  "res:/dx9/model/spaceobjectfactory/hulls/sh01_cr_lvl3.black",
  "res:/dx9/model/spaceobjectfactory/hulls/shoe01_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/slf2_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/soeb1_t1_wreck.black",
  "res:/dx9/model/spaceobjectfactory/hulls/tg_sentry01.black",
  "res:/dx9/model/spaceobjectfactory/hulls/tgc02_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/tgfu06_wreck.black",
  "res:/dx9/model/spaceobjectfactory/hulls/tgsy01.black",
  "res:/dx9/model/spaceobjectfactory/hulls/ud3.black",
  "res:/dx9/model/spaceobjectfactory/hulls/usj_t1.black",
  "res:/dx9/model/spaceobjectfactory/hulls/uwb01_t1.black",
  "res:/dx9/model/spaceobjectfactory/layouts/asteroidset02.black",
  "res:/dx9/model/spaceobjectfactory/layouts/deafob01_layout.black",
  "res:/dx9/model/spaceobjectfactory/layouts/deashc01_layout.black",
  "res:/dx9/model/spaceobjectfactory/layouts/deathless_hangar.black",
  "res:/dx9/model/spaceobjectfactory/layouts/hangar_announcements.black",
  "res:/dx9/model/spaceobjectfactory/layouts/jbg5_layout.black",
  "res:/dx9/model/spaceobjectfactory/layouts/js4_layout.black",
  "res:/dx9/model/spaceobjectfactory/layouts/js5_layout.black",
  "res:/dx9/model/spaceobjectfactory/layouts/library_generic.black",
  "res:/dx9/model/spaceobjectfactory/layouts/small_docks.black",
  "res:/dx9/model/spaceobjectfactory/layouts/upwell_capitalhangar.black",
  "res:/dx9/model/spaceobjectfactory/layouts/upwell_hangar.black",
  "res:/dx9/model/spaceobjectfactory/layouts/upwell_hangar_lowsec.black",
  "res:/dx9/model/spaceobjectfactory/layouts/upwell_innerwall_lowsec.black",
  "res:/dx9/model/spaceobjectfactory/layouts/upwell_minihangar.black",
  "res:/dx9/model/spaceobjectfactory/layouts/upwell_minihangar_instanced.black",
  "res:/dx9/model/spaceobjectfactory/layouts/upwell_platform.black",
  "res:/dx9/model/spaceobjectfactory/materials/black_gunmetal_metallic.black",
  "res:/dx9/model/spaceobjectfactory/materials/black_onyx_polished.black",
  "res:/dx9/model/spaceobjectfactory/materials/blue_electricfrost_metallic.black",
  "res:/dx9/model/spaceobjectfactory/materials/brown_dust_coated.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_azure_gloss_000_100_010_cs180.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_blue_gloss_000_100_010.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_blue_vibrant_bright_coated_232_79_74.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_cherryred_matt_000_080_100.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_clover_gloss_000_060_100.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_cyan_satin_000_100_100.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_malachite_matt_000_080_100.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_pea_vibrant_medium_satin_90_96_30.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_red_satin_000_100_100.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_redorange_matt_000_100_050.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_royal_matt_000_100_100.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_safetyorange_matt_000_060_100.black",
  "res:/dx9/model/spaceobjectfactory/materials/cosm_turquoise_gloss_000_100_050.black",
  "res:/dx9/model/spaceobjectfactory/materials/crystal_blue_01.black",
  "res:/dx9/model/spaceobjectfactory/materials/crystal_moon_orange_secondary.black",
  "res:/dx9/model/spaceobjectfactory/materials/gold_dark_brushed.black",
  "res:/dx9/model/spaceobjectfactory/materials/green_heavy_matt.black",
  "res:/dx9/model/spaceobjectfactory/materials/green_lime_emissive_light.black",
  "res:/dx9/model/spaceobjectfactory/materials/grey_machine_metallic.black",
  "res:/dx9/model/spaceobjectfactory/materials/grey_tungsten_matt.black",
  "res:/dx9/model/spaceobjectfactory/materials/orange_firestorm_metallic.black",
  "res:/dx9/model/spaceobjectfactory/materials/red_crimson_enamel.black",
  "res:/dx9/model/spaceobjectfactory/materials/rock_magma_dirt.black",
  "res:/dx9/model/spaceobjectfactory/materials/white_blueiridescent_polished.black",
  "res:/dx9/model/spaceobjectfactory/materials/white_snow_polished.black",
  "res:/dx9/model/spaceobjectfactory/patterns/ambulance_minmatar_assymetrical.black",
  "res:/dx9/model/spaceobjectfactory/patterns/anniversaryxv_minmatar.black",
  "res:/dx9/model/spaceobjectfactory/patterns/beat_05.black",
  "res:/dx9/model/spaceobjectfactory/patterns/blackops_amarr01.black",
  "res:/dx9/model/spaceobjectfactory/patterns/capsuleerday_18_ore.black",
  "res:/dx9/model/spaceobjectfactory/patterns/capsuleerday_24_gallente.black",
  "res:/dx9/model/spaceobjectfactory/patterns/capsuleerday_25_caldari.black",
  "res:/dx9/model/spaceobjectfactory/patterns/ccptv_ore.black",
  "res:/dx9/model/spaceobjectfactory/patterns/cny_2026_amarr.black",
  "res:/dx9/model/spaceobjectfactory/patterns/coronation_amarr.black",
  "res:/dx9/model/spaceobjectfactory/patterns/empire_minmatar.black",
  "res:/dx9/model/spaceobjectfactory/patterns/firestorm_gallente.black",
  "res:/dx9/model/spaceobjectfactory/patterns/glacialdrift_concord.black",
  "res:/dx9/model/spaceobjectfactory/patterns/glittering_dream_gallente.black",
  "res:/dx9/model/spaceobjectfactory/patterns/guristas_aether.black",
  "res:/dx9/model/spaceobjectfactory/patterns/headhunter_gallente.black",
  "res:/dx9/model/spaceobjectfactory/patterns/holiday2019_minmatar.black",
  "res:/dx9/model/spaceobjectfactory/patterns/huntsman_gallente.black",
  "res:/dx9/model/spaceobjectfactory/patterns/inde_amarr.black",
  "res:/dx9/model/spaceobjectfactory/patterns/mabebu_amarr.black",
  "res:/dx9/model/spaceobjectfactory/patterns/metalbee_minmatar.black",
  "res:/dx9/model/spaceobjectfactory/patterns/nautgripur_ore.black",
  "res:/dx9/model/spaceobjectfactory/patterns/sanshabase.black",
  "res:/dx9/model/spaceobjectfactory/patterns/serenity_water.black",
  "res:/dx9/model/spaceobjectfactory/patterns/starsstripes_amarr.black",
  "res:/dx9/model/spaceobjectfactory/patterns/triglavian_hunter_amarr.black",
  "res:/dx9/model/spaceobjectfactory/patterns/vs_gallente.black",
  "res:/dx9/model/spaceobjectfactory/patterns/winter_minmatar.black",
  "res:/dx9/model/spaceobjectfactory/patterns/xvii_prize.black",
  "res:/dx9/model/spaceobjectfactory/races/amarr.black",
  "res:/dx9/model/spaceobjectfactory/races/angel.black",
  "res:/dx9/model/spaceobjectfactory/races/asteroid.black",
  "res:/dx9/model/spaceobjectfactory/races/caldari.black",
  "res:/dx9/model/spaceobjectfactory/races/concord.black",
  "res:/dx9/model/spaceobjectfactory/races/corpse.black",
  "res:/dx9/model/spaceobjectfactory/races/deathless.black",
  "res:/dx9/model/spaceobjectfactory/races/gallente.black",
  "res:/dx9/model/spaceobjectfactory/races/generic.black",
  "res:/dx9/model/spaceobjectfactory/races/minmatar.black",
  "res:/dx9/model/spaceobjectfactory/races/mordu.black",
  "res:/dx9/model/spaceobjectfactory/races/ore.black",
  "res:/dx9/model/spaceobjectfactory/races/sansha.black",
  "res:/dx9/model/spaceobjectfactory/races/sleeper.black",
  "res:/dx9/model/spaceobjectfactory/races/soct.black",
  "res:/dx9/model/spaceobjectfactory/races/talocan.black",
  "res:/dx9/model/spaceobjectfactory/races/triglavian.black",
  // Turrets, structures, stations, gates, deployables, outposts, artifacts (385)
  "res:/dx9/model/artifact/colony/battleship/colb1/effects/colb1_fx.black",
  "res:/dx9/model/artifact/universal/ballandpillar/ubp01/effects/ubp01_fx.black",
  "res:/dx9/model/artifact/universal/concentricrings/effects/ucr_fx_01a.black",
  "res:/dx9/model/artifact/universal/monolith/fx/umo_fx.black",
  "res:/dx9/model/deployables/amarr/navigation/shipcaster/effects/ashc_01_fx.black",
  "res:/dx9/model/deployables/amarr/navigation/shipcaster/effects/socket_ashc_incontruction_holomesh.black",
  "res:/dx9/model/deployables/caldari/navigation/shipcaster/effects/cshc_01a_fx.black",
  "res:/dx9/model/deployables/deathless/forwardoperating/basepad/effects/deafob01_cloakinit_01c.black",
  "res:/dx9/model/deployables/deathless/forwardoperating/basepad/effects/plug_mdeha_hangar_fx_01a.black",
  "res:/dx9/model/deployables/deathless/mercenaryden/deamd01/effects/deamd01_fx_01b.black",
  "res:/dx9/model/deployables/deathless/mercenaryden/deamd01/wreck/deamd01a_t1_wreck_cloud.black",
  "res:/dx9/model/deployables/gallente/container/hacking/fx/gconhack_fx_01a.black",
  "res:/dx9/model/deployables/gallente/navigation/landingpad/wreck/glap01_wreck_cloud.black",
  "res:/dx9/model/deployables/generic/anti-stealth/ddd01/effects/ddd_shiphit_fx.black",
  "res:/dx9/model/deployables/generic/citadel/m/cm1/effects/cm1_festival_winter_3_01b.black",
  "res:/dx9/model/deployables/generic/citadel/m/cm1/effects/cm1_festival_winter_3_01h.black",
  "res:/dx9/model/deployables/generic/citadel/m/cm1/wreck/effect/fire.black",
  "res:/dx9/model/deployables/generic/citadel/xl/cxl1/wreck/cxl1_t1_wreck_cloud.black",
  "res:/dx9/model/deployables/generic/harvester/gh01/effects/gh01_fx.black",
  "res:/dx9/model/deployables/generic/industrialarray/l/ial1/wreck/effect/fire.black",
  "res:/dx9/model/deployables/generic/industrialarray/m/iam1/effects/iam1_t1_fx.black",
  "res:/dx9/model/deployables/generic/industrialarray/xl/iaxl1/effects/iaxl1_traffic.black",
  "res:/dx9/model/deployables/generic/moonminer/fx/uw_mm01_fx_01a.black",
  "res:/dx9/model/deployables/generic/navigation/cynojammer/wreck/cyj01_wreck_cloud.black",
  "res:/dx9/model/deployables/generic/navigation/shipcaster/effects/plug_pylon_fx_01a.black",
  "res:/dx9/model/deployables/generic/navigation/shipcaster/effects/shipcaster_buildup_fx_01a.black",
  "res:/dx9/model/deployables/generic/publicity/monument/monjs1/effect/monjs1_basefx_01a.black",
  "res:/dx9/model/deployables/generic/publicity/monument/monjs1/sound_sfx_ctrl.black",
  "res:/dx9/model/deployables/generic/publicity/monument/monpch1/sound_sfx_ctrl.black",
  "res:/dx9/model/deployables/generic/publicity/monument/shared/effects/lightset_fx_01a.black",
  "res:/dx9/model/deployables/generic/refinery/m/effects/refm_npe_fx.black",
  "res:/dx9/model/deployables/generic/refinery/s/effects/refs_t1_fx.black",
  "res:/dx9/model/deployables/generic/shieldgenerator/gsg01/effects/gsg01_fx.black",
  "res:/dx9/model/deployables/generic/skyhook/head/effects/shoh01_t1_silo_100_heat_01a.black",
  "res:/dx9/model/deployables/generic/skyhook/head/effects/shoh01_t1_silo_75_heat_01a.black",
  "res:/dx9/model/deployables/generic/skyhook/head/effects/shoh01_t1_silo_fx_lava_01a.black",
  "res:/dx9/model/deployables/generic/skyhook/head/effects/skyhook_structure_ctrl.black",
  "res:/dx9/model/deployables/generic/skyhook/lowerplatform/effects/sholp_fx.black",
  "res:/dx9/model/deployables/generic/titanyard/gty01/effects/gty01_hotel_fx.black",
  "res:/dx9/model/deployables/minmatar/container/hacking/fx/mconhack01_fx_01a.black",
  "res:/dx9/model/deployables/mobile/bountymonitor/mbm_t1_fx.black",
  "res:/dx9/model/deployables/mobile/bountymonitor/upwell/effects/mbm_uw_t1_fx_controller.black",
  "res:/dx9/model/deployables/mobile/microjumpdrive/mmjd_t1_fx.black",
  "res:/dx9/model/deployables/sovereignty/disruptor/sd1/sd1_t1_fx.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_cn/effects/sh01_cn_fx.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_cr/effects/sh01_cr_lvl3_ctrl.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_crc/effects/sh01_crc_ctrl.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_cs/effects/sh01_cs_fx_01a.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_mu/effects/sh01_muiso_l_ctrl.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_mu/effects/sh01_muiso_m_ctrl.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_mu/effects/sh01_mumeg_l_fx.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_mu/effects/sh01_mumex_l_fx.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_mu/effects/sh01_munoc_m_ctrl.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_mu/effects/sh01_mupye_l_ctrl.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_mu/effects/sh01_mupye_m_ctrl.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_mu/effects/sh01_mutri_m_ctrl.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_mu/effects/sh01_mutri_s_fx.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_mu/effects/sh01_muzyd_m_fx.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_pda/effects/sh01_epda_fx.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_pda/effects/sh01_spda_ctrl.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_scc/effects/sh01_scc_ctrl.black",
  "res:/dx9/model/deployables/sovereignty/sovhub/sh01/modules/sh01_se/effects/sh01_se_ctrl.black",
  "res:/dx9/model/gates/warpgates/wgl01/effects/wgl01_fx.black",
  "res:/dx9/model/gates/warpgates/wgs01/effects/wgs01_fx.black",
  "res:/dx9/model/jumpgate/amarr/abg/effect/abg_fx.black",
  "res:/dx9/model/jumpgate/amarr/abg/effect/abg_invasion_result_a_fx.black",
  "res:/dx9/model/jumpgate/amarr/abg/effect/abg_suppression_01a.black",
  "res:/dx9/model/jumpgate/amarr/ahg/effect/ahg_invasion_result_a_fx.black",
  "res:/dx9/model/jumpgate/amarr/asg/effect/asg_corruption.black",
  "res:/dx9/model/jumpgate/amarr/asg/effect/asg_invasion_result_a_fx.black",
  "res:/dx9/model/jumpgate/amarr/asg/effect/asg_invasion_result_b_fx.black",
  "res:/dx9/model/jumpgate/amarr/asmg/effect/asmg_fx_01a.black",
  "res:/dx9/model/jumpgate/amarr/asmg/effect/asmg_invasion_fx_loader.black",
  "res:/dx9/model/jumpgate/amarr/asmg/effect/asmg_suppression_01a.black",
  "res:/dx9/model/jumpgate/caldari/cbg/construction/effect/cbg_s2_construction_fx.black",
  "res:/dx9/model/jumpgate/caldari/cbg/effect/cbg_invasion_fx_loader.black",
  "res:/dx9/model/jumpgate/caldari/cbg/effect/cbg_propaganda_01a.black",
  "res:/dx9/model/jumpgate/caldari/cbg/effect/cbg_suppression_01a_loader.black",
  "res:/dx9/model/jumpgate/caldari/chg/effect/chg_damaged_fx.black",
  "res:/dx9/model/jumpgate/caldari/chg/effect/chg_fx.black",
  "res:/dx9/model/jumpgate/caldari/chg/effect/chg_invasion_result_a_fx.black",
  "res:/dx9/model/jumpgate/caldari/chg/effect/chg_suppression_01a.black",
  "res:/dx9/model/jumpgate/caldari/csg/effect/csg_fx.black",
  "res:/dx9/model/jumpgate/caldari/csg/effect/csg_suppression_01a.black",
  "res:/dx9/model/jumpgate/caldari/csmg/effect/csmg_damaged_fx.black",
  "res:/dx9/model/jumpgate/caldari/csmg/effect/csmg_fracture_fx.black",
  "res:/dx9/model/jumpgate/caldari/csmg/effect/csmg_suppression_01a.black",
  "res:/dx9/model/jumpgate/caldari/csmg/effect/csmg_suppression_01a_loader.black",
  "res:/dx9/model/jumpgate/concord/consmg/effects/consmg_fx_01a.black",
  "res:/dx9/model/jumpgate/gallente/gbg/effect/gbg_corruption.black",
  "res:/dx9/model/jumpgate/gallente/gbg/effect/gbg_propaganda_01a.black",
  "res:/dx9/model/jumpgate/gallente/ghg/effect/ghg_corruption.black",
  "res:/dx9/model/jumpgate/gallente/ghg/effect/ghg_fx.black",
  "res:/dx9/model/jumpgate/gallente/ghg/effect/ghg_suppression_01a.black",
  "res:/dx9/model/jumpgate/gallente/ghg/wreck/ghg_wreck_fx.black",
  "res:/dx9/model/jumpgate/gallente/gsg/effect/gsg_fx_01a.black",
  "res:/dx9/model/jumpgate/gallente/gsg/effect/gsg_suppression_01a_loader.black",
  "res:/dx9/model/jumpgate/gallente/gsmg/effect/gsmg_invasion_result_a_fx.black",
  "res:/dx9/model/jumpgate/gallente/gsmg/effect/gsmg_suppression_01a_loader.black",
  "res:/dx9/model/jumpgate/gallente/gvg/effect/gvg_corruption.black",
  "res:/dx9/model/jumpgate/gallente/gvg/effect/gvg_suppression_01a_loader.black",
  "res:/dx9/model/jumpgate/gallente/state/effects/gstate_gate_large_01a_traffic_fx.black",
  "res:/dx9/model/jumpgate/jove/jbg1/effect/jbg4_fx_01.black",
  "res:/dx9/model/jumpgate/minmatar/mbg/effect/mbg_corruption.black",
  "res:/dx9/model/jumpgate/minmatar/mbg/effect/mbg_propaganda_01a.black",
  "res:/dx9/model/jumpgate/minmatar/mhg/effect/mhg_corruption.black",
  "res:/dx9/model/jumpgate/minmatar/mhg/effect/mhg_fx.black",
  "res:/dx9/model/jumpgate/minmatar/mhg/effect/mhg_invasion_result_b_fx.black",
  "res:/dx9/model/jumpgate/minmatar/mhg/effect/mhg_suppression_01a.black",
  "res:/dx9/model/jumpgate/minmatar/msg/effect/msg_corruption.black",
  "res:/dx9/model/jumpgate/minmatar/msg/effect/msg_invasion_fx_loader.black",
  "res:/dx9/model/jumpgate/minmatar/msmg/effect/msmg_corruption.black",
  "res:/dx9/model/jumpgate/minmatar/msmg/effect/msmg_invasion_result_b_fx.black",
  "res:/dx9/model/jumpgate/minmatar/state/effects/mstate_gate_large_01a_traffic_fx.black",
  "res:/dx9/model/jumpgate/minmatar/state/effects/mstate_gate_medium_01a_traffic_fx.black",
  "res:/dx9/model/jumpgate/shared/fx/invasionpropagationdarksmoke_01a.black",
  "res:/dx9/model/jumpgate/shared/fx/invasionpropagationdarksmoke_01a_small.black",
  "res:/dx9/model/jumpgate/shared/fx/invasionpropagationelectro_tgside_01a_small.black",
  "res:/dx9/model/jumpgate/shared/fx/stanfoscale_02a.black",
  "res:/dx9/model/jumpgate/smuggler/ssg/effect/ssg_fx_01a.black",
  "res:/dx9/model/jumpgate/triglavian/tgg1/effects/tgg01_fx.black",
  "res:/dx9/model/jumpgate/triglavian/tgg2/effects/tgg02_t_space_ctrl.black",
  "res:/dx9/model/outposts/amarr/ao1/effects/ao1_traffic.black",
  "res:/dx9/model/outposts/amarr/ao1/wreck/ao1_t1_wreck_cloud.black",
  "res:/dx9/model/outposts/amarr/ao1/wreck/effect/ao1_infested.black",
  "res:/dx9/model/outposts/amarr/ao1l/wreck/ao1l_t1_wreck_cloud.black",
  "res:/dx9/model/outposts/caldari/co1/effects/co1_t1_guristas_fx_01a.black",
  "res:/dx9/model/outposts/caldari/co1/effects/co1_traffic.black",
  "res:/dx9/model/outposts/caldari/co1/wreck/effect/co1_infested.black",
  "res:/dx9/model/outposts/caldari/co1l/effects/co1l_traffic.black",
  "res:/dx9/model/outposts/caldari/co1l/wreck/co1l_t1_wreck_cloud.black",
  "res:/dx9/model/outposts/gallente/go1/effects/go1_hotel_fx_01a.black",
  "res:/dx9/model/outposts/gallente/go1/effects/go1_paragon_fx_00.black",
  "res:/dx9/model/outposts/gallente/go1/effects/go1_traffic.black",
  "res:/dx9/model/outposts/gallente/go1l/effects/go1l_traffic.black",
  "res:/dx9/model/outposts/gallente/go1l/wreck/go1l_t1_wreck_cloud.black",
  "res:/dx9/model/outposts/minmatar/mo1/effects/mo1_t1_angel_fx_01a.black",
  "res:/dx9/model/outposts/minmatar/mo1/wreck/effect/mo1_infested.black",
  "res:/dx9/model/outposts/minmatar/mo1l/effects/mo1l_traffic.black",
  "res:/dx9/model/outposts/minmatar/mo1l/wreck/effect/fire.black",
  "res:/dx9/model/outposts/minmatar/mo1l/wreck/mo1l_t1_wreck_cloud.black",
  "res:/dx9/model/station/air/airs1/effects/airs1_traffic.black",
  "res:/dx9/model/station/air/airs1/effects/fxholobillboards.black",
  "res:/dx9/model/station/air/airs1/wreck/effects/air_wreck_smokepillar_01a.black",
  "res:/dx9/model/station/air/airs2/effects/airs2_traffic.black",
  "res:/dx9/model/station/air/airs2/sound_atmo_airs2.black",
  "res:/dx9/model/station/amarr/as1/effects/as1_corruption_vdb_cloud_01a.black",
  "res:/dx9/model/station/amarr/as1/effects/as1_suppression_01a.black",
  "res:/dx9/model/station/amarr/as10/wreck/sofhull_as10_wreck_cloud.black",
  "res:/dx9/model/station/amarr/as2/effects/as2_corruption_01a_loader.black",
  "res:/dx9/model/station/amarr/as2/effects/as2_traffic.black",
  "res:/dx9/model/station/amarr/as3/effects/as3_traffic.black",
  "res:/dx9/model/station/amarr/as4/effects/as4_traffic.black",
  "res:/dx9/model/station/amarr/as5/effects/as5_propaganda_01a.black",
  "res:/dx9/model/station/amarr/as5/effects/as5_suppression_01a_loader.black",
  "res:/dx9/model/station/amarr/as6/effects/as6_suppression_01a.black",
  "res:/dx9/model/station/amarr/as7/effects/as7_corruption_01a_loader.black",
  "res:/dx9/model/station/amarr/as7/effects/as7_suppression_01a_loader.black",
  "res:/dx9/model/station/amarr/as8/effects/as8_suppression_01a_loader.black",
  "res:/dx9/model/station/amarr/as9/effects/as9_suppression_01a.black",
  "res:/dx9/model/station/caldari/cs1/effects/cs1_corruption.black",
  "res:/dx9/model/station/caldari/cs1/effects/cs1_corruption_vdb_cloud_01a.black",
  "res:/dx9/model/station/caldari/cs2/effects/cs2_corruption_vdb_cloud_01a.black",
  "res:/dx9/model/station/caldari/cs2/effects/cs2_suppression_01a_loader.black",
  "res:/dx9/model/station/caldari/cs3/effects/cs3_corruption_vdb_cloud_01a.black",
  "res:/dx9/model/station/caldari/cs4/effects/cs4_corruption_vdb_cloud_01a.black",
  "res:/dx9/model/station/caldari/cs5/effects/cs5_corruption_vdb_cloud_01a.black",
  "res:/dx9/model/station/caldari/cs5/wreck/cs5_wreck_cloud.black",
  "res:/dx9/model/station/caldari/cs7/effects/cs7_corruption_01a_loader.black",
  "res:/dx9/model/station/caldari/cs8/effect/main_furnace_inactive.black",
  "res:/dx9/model/station/caldari/cs8/effects/cs8_corruption_01a_loader.black",
  "res:/dx9/model/station/caldari/cs8/effects/cs8_suppression_01a.black",
  "res:/dx9/model/station/caldari/cs9/effects/cs9_phase1_mass_fx.black",
  "res:/dx9/model/station/caldari/cs9/effects/cs9_traffic_p1_sc_01a.black",
  "res:/dx9/model/station/caldari/cs9/effects/jita_holomass_stage_c.black",
  "res:/dx9/model/station/caldari/jita/effects/jita_backcenter_weekday_01a.black",
  "res:/dx9/model/station/caldari/jita/effects/jita_industrial_weekend_01a.black",
  "res:/dx9/model/station/caldari/jita/effects/jita_lightsource_white_01a.black",
  "res:/dx9/model/station/caldari/jita/effects/jita_storage_activitylevel_low_01a.black",
  "res:/dx9/model/station/caldari/jita/effects/jita_structure_firework_01e.black",
  "res:/dx9/model/station/caldari/state/effect/cstate_large_01a_traffic_fx.black",
  "res:/dx9/model/station/gallente/gs1/effects/gs1_corruption_01a_loader.black",
  "res:/dx9/model/station/gallente/gs1/effects/gs1_suppression_01a.black",
  "res:/dx9/model/station/gallente/gs2/effects/gs2_suppression_01a.black",
  "res:/dx9/model/station/gallente/gs2/effects/gs2_traffic.black",
  "res:/dx9/model/station/gallente/gs3/effects/gs3_suppression_01a.black",
  "res:/dx9/model/station/gallente/gs4/effects/gs4_suppression_01a.black",
  "res:/dx9/model/station/gallente/gs5/effects/gs5_suppression_01a.black",
  "res:/dx9/model/station/gallente/gs6/effects/gs6_corruption_01a_loader.black",
  "res:/dx9/model/station/gallente/gs6/effects/gs6_suppression_01a.black",
  "res:/dx9/model/station/gallente/gs7/effects/gs7_suppression_01a.black",
  "res:/dx9/model/station/gallente/gs7/effects/gs7_traffic.black",
  "res:/dx9/model/station/gallente/gs8/effects/gs8_suppression_01a.black",
  "res:/dx9/model/station/jove/js4/effects/js4_fx_01a.black",
  "res:/dx9/model/station/minmatar/ms1/effects/ms1_corruption_01a_loader.black",
  "res:/dx9/model/station/minmatar/ms1/effects/ms1_suppression_01a_loader.black",
  "res:/dx9/model/station/minmatar/ms2/effects/ms2_corruption_01a_loader.black",
  "res:/dx9/model/station/minmatar/ms3/effects/ms3_corruption_01a_loader.black",
  "res:/dx9/model/station/minmatar/ms3/effects/ms3_propaganda_01a.black",
  "res:/dx9/model/station/minmatar/ms3/effects/multieffect_ms3_scorched_01a.black",
  "res:/dx9/model/station/minmatar/ms4/effects/ms4_propaganda_01a.black",
  "res:/dx9/model/station/minmatar/ms5/effects/ms5_propaganda_01a.black",
  "res:/dx9/model/station/minmatar/ms6/effects/ms6_corruption_01a_loader.black",
  "res:/dx9/model/station/minmatar/ms6/effects/ms6_propaganda_01a.black",
  "res:/dx9/model/station/minmatar/ms7/effects/ms7_propaganda_01a.black",
  "res:/dx9/model/station/minmatar/ms7/effects/ms7_suppression_01a_loader.black",
  "res:/dx9/model/station/rogue/superstructure/rdss1/effect/rdss1_reactor_fx.black",
  "res:/dx9/model/station/triglavian/tgs1/effects/tgs1_cloakinit_01b_fx.black",
  "res:/dx9/model/station/triglavian/tgs1/tgs1_uc/effects/tgs1_uc2_scaffolding.black",
  "res:/dx9/model/station/triglavian/tgs1/tgs1_uc/effects/tgs1_uc3_scaffolding.black",
  "res:/dx9/model/station/triglavian/tgs1/tgs1_uc/effects/tgs1_uc3_sphere.black",
  "res:/dx9/model/structure/amarr/modular/construction/effects/amc_01a_containterbuildup_fx.black",
  "res:/dx9/model/structure/amarr/modular/harbour/effects/amh_l_01a_100.black",
  "res:/dx9/model/structure/amarr/modular/harbour/effects/amh_l_01a_traffic.black",
  "res:/dx9/model/structure/amarr/modular/harbour/effects/amh_s_01a_0.black",
  "res:/dx9/model/structure/amarr/modular/harbour/effects/amh_xl_01a_100.black",
  "res:/dx9/model/structure/amarr/modular/harbour/effects/amh_xl_01a_fx.black",
  "res:/dx9/model/structure/amarr/modular/hologram/effects/bloodraider_hologram_s_01a_fx.black",
  "res:/dx9/model/structure/angel/controltower/angct1/wreck/angct1_t1a_wreck_cloud.black",
  "res:/dx9/model/structure/angel/npe/frigateminingwreck/effect/angf1_wreck_cloud.black",
  "res:/dx9/model/structure/caldari/comstation/controller/ctrl_ccoms_time_release_01a.black",
  "res:/dx9/model/structure/caldari/comstation/effects/ccs_phase1_stage_b_fx.black",
  "res:/dx9/model/structure/caldari/comstation/effects/coms_and_science_fx_01a.black",
  "res:/dx9/model/structure/caldari/connection/effects/c_connection_p1_sc_fx_02a.black",
  "res:/dx9/model/structure/caldari/modular/connection/effects/cmc_hub_01a_fx.black",
  "res:/dx9/model/structure/caldari/modular/construction/effects/cal_container_buildupfx_01a.black",
  "res:/dx9/model/structure/caldari/modular/harbour/effects/cmh_l_01a_40.black",
  "res:/dx9/model/structure/caldari/modular/harbour/effects/cmh_l_01a_fx.black",
  "res:/dx9/model/structure/caldari/modular/harbour/effects/cmh_m_01a_50.black",
  "res:/dx9/model/structure/caldari/modular/harbour/effects/cmh_s_01a_75.black",
  "res:/dx9/model/structure/caldari/modular/harbour/effects/cmh_xl_01a_fx.black",
  "res:/dx9/model/structure/caldari/modular/hologram/effects/upwell_hologram_s_01a_fx.black",
  "res:/dx9/model/structure/caldari/modular/structure/effects/cal_structure_m_07a_fx_01a.black",
  "res:/dx9/model/structure/caldari/spaceelevator/hub/effects/celevator_traffic_low.black",
  "res:/dx9/model/structure/caldari/spaceelevator/hub/effects/moonhub_fx_01a.black",
  "res:/dx9/model/structure/deathless/modular/construction/effects/dea_containerbuildup_fx_01a.black",
  "res:/dx9/model/structure/gallente/modular/harbour/effects/gmh_l_01a_0.black",
  "res:/dx9/model/structure/gallente/modular/harbour/effects/gmh_m_01a_0.black",
  "res:/dx9/model/structure/gallente/modular/harbour/effects/gmh_m_01a_75.black",
  "res:/dx9/model/structure/gallente/modular/harbour/effects/gmh_s_01a_0.black",
  "res:/dx9/model/structure/gallente/modular/harbour/effects/gmh_xl_01a_0.black",
  "res:/dx9/model/structure/gallente/modular/harbour/effects/gmh_xl_01a_40.black",
  "res:/dx9/model/structure/gallente/modular/hologram/effects/gal_navy_hologram_s_01a_fx.black",
  "res:/dx9/model/structure/generic/construction/dock_02/effects/gen_cd02_fx_01a.black",
  "res:/dx9/model/structure/generic/construction/dock_05/effect/gen_cd05_fx_01.black",
  "res:/dx9/model/structure/generic/underconstruction/array/effects/gen_uca02b_fx.black",
  "res:/dx9/model/structure/generic/underconstruction/array/effects/gen_uca_02_fx.black",
  "res:/dx9/model/structure/generic/underconstruction/array/effects/trafficd_fx.black",
  "res:/dx9/model/structure/hacking/hs1/wreck/hs1_t1_wreck_cloud.black",
  "res:/dx9/model/structure/jove/defense/fx/jd_sentry_fx_01a.black",
  "res:/dx9/model/structure/jove/tower/jto1/controller/ctrl_jto_01a.black",
  "res:/dx9/model/structure/minmatar/modular/harbour/effects/mmh_l_01a_40.black",
  "res:/dx9/model/structure/minmatar/modular/harbour/effects/mmh_m_01a_10.black",
  "res:/dx9/model/structure/minmatar/modular/harbour/effects/mmh_m_01a_25.black",
  "res:/dx9/model/structure/minmatar/modular/harbour/effects/mmh_s_01a_10.black",
  "res:/dx9/model/structure/minmatar/modular/harbour/effects/mmh_s_01a_75.black",
  "res:/dx9/model/structure/minmatar/modular/harbour/effects/mmh_xl_01a_0.black",
  "res:/dx9/model/structure/minmatar/modular/harbour/effects/mmh_xl_01a_fx.black",
  "res:/dx9/model/structure/minmatar/refinery/mref01/effects/mref01_fx.black",
  "res:/dx9/model/structure/monument/base/plinth_01/effects/plinth_01_discovery_02a.black",
  "res:/dx9/model/structure/monument/base/plinth_01/effects/plinth_01_gallenteelection_roden_01a.black",
  "res:/dx9/model/structure/monument/base/plinth_01/effects/plinth_01_gallentenavy_01a.black",
  "res:/dx9/model/structure/monument/cemetery/moc1/effects/moc1_fx.black",
  "res:/dx9/model/structure/monument/m2xfe/effects/m2xfe_onshipfx_01a.black",
  "res:/dx9/model/structure/planetary/gas/extractor/extg_t2/extg_t2.black",
  "res:/dx9/model/structure/planetary/hostile/extractor/exth_t1/exth_t1.black",
  "res:/dx9/model/structure/planetary/hostile/storage/storh_t1/storh_t1.black",
  "res:/dx9/model/structure/planetary/oceanic/extractor/exto_t3/exto_t3.black",
  "res:/dx9/model/structure/planetary/oceanic/processing/proco_t2/proco_t2.black",
  "res:/dx9/model/structure/planetary/terrestrial/extractor/extt_t3/extt_t3.black",
  "res:/dx9/model/structure/planetary/terrestrial/processing/proct_t1/proct_t1.black",
  "res:/dx9/model/structure/planetary/terrestrial/spaceport/portt_t1/portt_t1.black",
  "res:/dx9/model/structure/rogue/modular/traffic/rd_traffic_1entryjoin_l_01a_fx.black",
  "res:/dx9/model/structure/rogue/modular/traffic/rd_traffic_1entryloop_l_04a_fx.black",
  "res:/dx9/model/structure/rogue/modular/traffic/rd_traffic_doubleloop_xl_03a_fx.black",
  "res:/dx9/model/structure/rogue/modular/traffic/rd_traffic_loop_m_01a_fx.black",
  "res:/dx9/model/structure/sansha/modular/hologram/effects/san_hologram_s_01a_fx.black",
  "res:/dx9/model/structure/talocan/defense/ta_linkagestructure/ta_ls01/cloaked/ta_ls01_cloaked.black",
  "res:/dx9/model/structure/triglavian/arena/tgar01/effects/tgar01_fx.black",
  "res:/dx9/model/structure/triglavian/fortificationunits/shared/effects/tgfu_materializechild_fx_01a.black",
  "res:/dx9/model/structure/triglavian/fortificationunits/tgfu02/effects/tgfu_gameplay_telegraphing_fx_02a.black",
  "res:/dx9/model/structure/triglavian/fortificationunits/tgfu04/effects/tgfu_04_fx_01a.black",
  "res:/dx9/model/structure/triglavian/fortificationunits/tgfu05/effects/tgfu_05_fx_01a.black",
  "res:/dx9/model/structure/triglavian/fortificationunits/tgfu06/effects/tgfu_gameplay_telegraphing_fx_06a.black",
  "res:/dx9/model/structure/triglavian/generator/tggen02/effects/tggen02_fx.black",
  "res:/dx9/model/structure/triglavian/generator/tggen03/effects/tggen_ctrl_01a.black",
  "res:/dx9/model/structure/triglavian/harvestingarray/tgha01/effects/tgha01_fx.black",
  "res:/dx9/model/structure/triglavian/miningrig/tgmr1/wreck/tgmr1_wreck_cloud.black",
  "res:/dx9/model/structure/triglavian/shipyard/effects/tgsy05_traffic.black",
  "res:/dx9/model/structure/triglavian/supportstructures/tgss01/effects/tgss01_fx.black",
  "res:/dx9/model/structure/triglavian/surface/driller/large/effects/tg1_l_driller_fx.black",
  "res:/dx9/model/structure/triglavian/tgdn01_uc/effects/tgdn01_uc2_fx.black",
  "res:/dx9/model/structure/triglavian/tgdn01_uc/effects/tgdn01_uc2_scaffoldingb.black",
  "res:/dx9/model/structure/triglavian/tgdn01_uc/effects/tgdn01_uc3_scaffoldingb.black",
  "res:/dx9/model/structure/triglavian/tower/tgt02/effects/tgt02_fx.black",
  "res:/dx9/model/structure/universal/armory/wreck/uarm01_t1_wreck_cloud.black",
  "res:/dx9/model/structure/universal/debris/drill/effects/drill_sparks_fx_01a.black",
  "res:/dx9/model/structure/upwell/defense/effects/uw_sentry01_fx.black",
  "res:/dx9/model/turret/atomic/m/atomic_m01_t1.black",
  "res:/dx9/model/turret/atomic/xl/atomic_xl01_fx.black",
  "res:/dx9/model/turret/chain/l/chain_l01_t1_fx_stretch_01a.black",
  "res:/dx9/model/turret/clonebay/xl/clonebay_xl01_t1.black",
  "res:/dx9/model/turret/drone/combatdrone_generic_fx.black",
  "res:/dx9/model/turret/drone/combatutil_energyneuralizer_t1.black",
  "res:/dx9/model/turret/drone/combatutil_webifier_t1.black",
  "res:/dx9/model/turret/drone/ewardrone_trackingdisruptor_fx.black",
  "res:/dx9/model/turret/drone/fighter_amarrbeam_t1.black",
  "res:/dx9/model/turret/drone/fighter_caldarirail_fx.black",
  "res:/dx9/model/turret/drone/fighter_minmatarartillery_t1.black",
  "res:/dx9/model/turret/drone/fighterbomber_gallente_fx.black",
  "res:/dx9/model/turret/drone/fighterbomber_sansha_t1.black",
  "res:/dx9/model/turret/drone/iceminingdrone_t1.black",
  "res:/dx9/model/turret/drone/logistic_shieldtransfer_t1.black",
  "res:/dx9/model/turret/drone/salvagedrone_fx.black",
  "res:/dx9/model/turret/drone/sleeperdrone_large_t1.black",
  "res:/dx9/model/turret/energy/beam/l/beam_heavydual_fx.black",
  "res:/dx9/model/turret/energy/beam/m/beam_focused_t1.black",
  "res:/dx9/model/turret/energy/beam/s/beam_medium_fx.black",
  "res:/dx9/model/turret/energy/pew/m/pew_t1.black",
  "res:/dx9/model/turret/energy/pulse/l/pulse_heavydual_t1.black",
  "res:/dx9/model/turret/energy/pulse/s/pulse_dual_t1.black",
  "res:/dx9/model/turret/energy/pulse/s/pulse_gatling_t1.black",
  "res:/dx9/model/turret/energy/pulse/xl/pulse_quadmega_fx.black",
  "res:/dx9/model/turret/hybrid/blast/l/blast_neutron_t1.black",
  "res:/dx9/model/turret/hybrid/blast/s/blast_electron_fx.black",
  "res:/dx9/model/turret/hybrid/blast/s/blast_neutron_t1.black",
  "res:/dx9/model/turret/hybrid/blast/xl/blast_quadneutron_fx.black",
  "res:/dx9/model/turret/hybrid/rail/l/rail_425mm_t1.black",
  "res:/dx9/model/turret/hybrid/rail/m/rail_150mmdual_t1.black",
  "res:/dx9/model/turret/hybrid/rail/s/rail_125mm_fx.black",
  "res:/dx9/model/turret/hybrid/rail/xl/rail_1000mmdual_t1.black",
  "res:/dx9/model/turret/jove/xl/jove_xl_fx.black",
  "res:/dx9/model/turret/launcher/bomb/bomb_impact_lockbreaker.black",
  "res:/dx9/model/turret/launcher/bomb/bomb_impact_scourge.black",
  "res:/dx9/model/turret/launcher/breacherheavy/breacherheavy_t1.black",
  "res:/dx9/model/turret/launcher/breacherlight/breacherlight_impact.black",
  "res:/dx9/model/turret/launcher/citadelcruise/citadelcruise_impact_mjolnir.black",
  "res:/dx9/model/turret/launcher/citadeltorpedo/citadeltorpedo_impact_mjolnir.black",
  "res:/dx9/model/turret/launcher/cruise/cruise_impact_nova.black",
  "res:/dx9/model/turret/launcher/festival/festival_fx.black",
  "res:/dx9/model/turret/launcher/festival/festival_impact_firework3.black",
  "res:/dx9/model/turret/launcher/festival/festival_t1.black",
  "res:/dx9/model/turret/launcher/heavy/heavy_fx.black",
  "res:/dx9/model/turret/launcher/heavy/heavy_impact_nova.black",
  "res:/dx9/model/turret/launcher/heavyassault/heavyassault_fx.black",
  "res:/dx9/model/turret/launcher/holiday/holiday_impact_amarr1.black",
  "res:/dx9/model/turret/launcher/holiday/holiday_impact_capsuleerday3.black",
  "res:/dx9/model/turret/launcher/holiday/holiday_impact_cherryblossom_01a.black",
  "res:/dx9/model/turret/launcher/holiday/holiday_impact_crimsonharvest1.black",
  "res:/dx9/model/turret/launcher/holiday/holiday_impact_easter_spots2.black",
  "res:/dx9/model/turret/launcher/holiday/holiday_impact_guristas2.black",
  "res:/dx9/model/turret/launcher/holiday/holiday_impact_sansha1.black",
  "res:/dx9/model/turret/launcher/holiday/holiday_impact_winter3.black",
  "res:/dx9/model/turret/launcher/holiday/who_event.black",
  "res:/dx9/model/turret/launcher/light/light_impact_nova.black",
  "res:/dx9/model/turret/launcher/light/light_missile.black",
  "res:/dx9/model/turret/launcher/rapidtorpedo/rapidtorpedo_impact_inferno.black",
  "res:/dx9/model/turret/launcher/rapidtorpedo/rapidtorpedo_t1.black",
  "res:/dx9/model/turret/launcher/rocket/rocket_impact_scourge.black",
  "res:/dx9/model/turret/launcher/sleeperlight/sleeperlight_fx.black",
  "res:/dx9/model/turret/launcher/torpedo/torpedo_missile.black",
  "res:/dx9/model/turret/mining/entropic/l/entropic_l01_fx.black",
  "res:/dx9/model/turret/mining/gas/gas_fx.black",
  "res:/dx9/model/turret/mining/standard/_wip/standard_fx.black",
  "res:/dx9/model/turret/mining/standard/standard_t1.black",
  "res:/dx9/model/turret/projectile/artil/l/artil_1200mmheavy_fx.black",
  "res:/dx9/model/turret/projectile/artil/m/artil_720mm_t1.black",
  "res:/dx9/model/turret/projectile/auto/l/auto_425mmdual_fx.black",
  "res:/dx9/model/turret/projectile/auto/l/auto_800mmheavy_t1.black",
  "res:/dx9/model/turret/projectile/auto/m/auto_220mm_fx.black",
  "res:/dx9/model/turret/projectile/auto/m/auto_425mm_t1.black",
  "res:/dx9/model/turret/projectile/auto/s/auto_150mm_t1.black",
  "res:/dx9/model/turret/projectile/auto/s/auto_200mm_t1.black",
  "res:/dx9/model/turret/repair/triglavian/m/repairtg_m01_fx.black",
  "res:/dx9/model/turret/sleepers/m/sleeper_m_fx.black",
  "res:/dx9/model/turret/structure/antiship/antiship_missile.black",
  "res:/dx9/model/turret/structure/doomsday/doomsdaylightning_01_st.black",
  "res:/dx9/model/turret/structure/flak/flak_impact_mediumrange.black",
  "res:/dx9/model/turret/structure/launcher/launcher_impact_shortrange.black",
  "res:/dx9/model/turret/structure/launcher/launcher_t1.black",
  "res:/dx9/model/turret/structure/moonminer/moonminer_tractor_fx.black",
  "res:/dx9/model/turret/structure/utilityb/utilityb_neutralizer_t1_fx.black",
  "res:/dx9/model/turret/structure/utilityc/utilityc_stasisweb_t1_fx.black",
  "res:/dx9/model/turret/structure/utilityc/utilityc_trackingdisruptor_t1_fx.black",
  "res:/dx9/model/turret/tractor/s/tractor_s_fx.black",
  // Celestials and world objects (146)
  "res:/dx9/model/celestial/asteroid/rock_04/effects/rock_04_cv3_effect.black",
  "res:/dx9/model/celestial/environment/cloud/cloudplanes/cloudplane_01/cloudplane_01a.black",
  "res:/dx9/model/celestial/environment/cloud/particle/dungeons/9146/room_00/environment_fx_00_9146.black",
  "res:/dx9/model/celestial/environment/cloud/volumetric/dungeons/6047/clouds_6047.black",
  "res:/dx9/model/celestial/environment/cloud/volumetric/dungeons/6051/clouds_6051.black",
  "res:/dx9/model/celestial/environment/cloud/volumetric/dungeons/6201/clouds_6201.black",
  "res:/dx9/model/celestial/environment/cloud/volumetric/dungeons/6203/clouds_6203.black",
  "res:/dx9/model/celestial/environment/cloud/volumetric/dungeons/6207/clouds_6207.black",
  "res:/dx9/model/celestial/environment/cloud/volumetric/dungeons/6435/clouds_6435.black",
  "res:/dx9/model/celestial/environment/cloud/volumetric/dungeons/6438/clouds_6437r2.black",
  "res:/dx9/model/celestial/environment/cloud/volumetric/dungeons/8820/clouds_8820.black",
  "res:/dx9/model/celestial/environment/cloud/volumetric/dungeons/8861/clouds_8861.black",
  "res:/dx9/model/celestial/environment/cloud/volumetric/dungeons/8862/clouds_8862.black",
  "res:/dx9/model/celestial/environment/crystal/crystalset_01/debris/cs1_debris_02.black",
  "res:/dx9/model/celestial/environment/crystal/crystalset_01/debris/cs1_debris_03.black",
  "res:/dx9/model/celestial/environment/crystal/crystalset_01/medium/cs1_m_01/effects/cs1_m_01_snowcover.black",
  "res:/dx9/model/celestial/environment/crystal/crystalset_01/medium/cs1_m_03/effects/cs1_m_03_snowcover.black",
  "res:/dx9/model/celestial/environment/crystal/crystalset_01/medium/cs1_m_05/effects/cs1_m_05_snowcover.black",
  "res:/dx9/model/celestial/environment/planet/gas/gas_02_background.black",
  "res:/dx9/model/celestial/environment/planet/moon/moon_02_background.black",
  "res:/dx9/model/celestial/environment/planet/plasma_blood/plasma_blood.black",
  "res:/dx9/model/celestial/environment/planet/sandstorm/npe_whitesandstorm.black",
  "res:/dx9/model/celestial/environment/rock/asteroidset_01/debris/as1_debris_03.black",
  "res:/dx9/model/celestial/environment/rock/asteroidset_01/large/as1_l_01/as1_l_01_debris.black",
  "res:/dx9/model/celestial/environment/rock/asteroidset_01/large/as1_l_03/as1_l_03_debris.black",
  "res:/dx9/model/celestial/environment/rock/asteroidset_01/small/as1_s_03/effects/as1_s_03_snowcover.black",
  "res:/dx9/model/celestial/environment/rock/asteroidset_02/large/single/as2_l_01/effects/as2_l_01_dust_v2.black",
  "res:/dx9/model/celestial/environment/rock/asteroidset_02/large/single/as2_l_04/effects/as2_l_04_dust.black",
  "res:/dx9/model/celestial/environment/rock/asteroidset_02/large/unique/as2_l_uniq_01/effects/as2_l_uniq_fx.black",
  "res:/dx9/model/celestial/environment/rock/asteroidset_02/xlarge/single/as2_xl_03/effects/as2_xl_03_dust.black",
  "res:/dx9/model/celestial/environment/rock/asteroidset_02/xlarge/single/as2_xl_04/effects/as2_xl_04_dust.black",
  "res:/dx9/model/celestial/environment/rock/asteroidset_06/large/single/as6_l_01/fx/as6_breacheroidfx_01a.black",
  "res:/dx9/model/celestial/environment/rock/pillarset_01/debris/ps1_debris_01.black",
  "res:/dx9/model/celestial/environment/rock/pillarset_01/medium/ps1_m_03/ps1_m_03_debris.black",
  "res:/dx9/model/celestial/environment/rock/pillarset_01/small/ps1_s_02/ps1_s_02_debris.black",
  "res:/dx9/model/celestial/environment/surface/barren/surface_barren_01/effects/surface_atmosphere_barren_01_fx.black",
  "res:/dx9/model/celestial/environment/surface/rings/surface_rings_01_background.black",
  "res:/dx9/model/celestial/environment/surface/volcanic/surface_volcanic_01/effects/surface_volcanic_01_fx.black",
  "res:/dx9/model/celestial/environment/surface/volcanic/surface_volcanic_01/effects/surface_volcanic_lightning_01_fx.black",
  "res:/dx9/model/celestial/environment/traffic/dungeon/2024/dungeon2024_traffic.black",
  "res:/dx9/model/celestial/landmark/landmark_carolinesstar_01a.black",
  "res:/dx9/model/celestial/landmark/landmark_pointofnoreturn_01a.black",
  "res:/dx9/model/celestial/rock/coral/coral_02/coral_02_clouds.black",
  "res:/dx9/model/celestial/rock/moon/chunk_l/chunk_l_cloud.black",
  "res:/dx9/model/celestial/rock/moon/moonchunk_modelrotationcurve.black",
  "res:/dx9/model/celestial/sun/phase/sun_blue_01a_phase_01.black",
  "res:/dx9/model/celestial/sun/phase/sun_blue_01a_phase_04.black",
  "res:/dx9/model/celestial/sun/phase/sun_blue_01b_phase_03.black",
  "res:/dx9/model/celestial/sun/phase/sun_blue_01c_phase_02.black",
  "res:/dx9/model/celestial/sun/phase/sun_blue_small_phase_00.black",
  "res:/dx9/model/celestial/sun/phase/sun_blue_small_phase_01.black",
  "res:/dx9/model/celestial/sun/phase/sun_blue_sun_phase_00.black",
  "res:/dx9/model/celestial/sun/phase/sun_blue_sun_phase_01.black",
  "res:/dx9/model/celestial/sun/phase/sun_blue_sun_phase_04.black",
  "res:/dx9/model/celestial/sun/phase/sun_yellow_01a_phase_01.black",
  "res:/dx9/model/celestial/sun/phase/sun_yellow_01b_phase_01.black",
  "res:/dx9/model/celestial/sun/phase/sun_yellow_01b_phase_03.black",
  "res:/dx9/model/celestial/sun/phase/sun_yellow_transition_00a.black",
  "res:/dx9/model/celestial/sun/sun_blue_01c.black",
  "res:/dx9/model/celestial/sun/sun_blue_kspace_triglavian_01a.black",
  "res:/dx9/model/celestial/sun/sun_blue_sun_01a.black",
  "res:/dx9/model/celestial/sun/sun_orange_01a.black",
  "res:/dx9/model/celestial/sun/sun_orange_radiating_01b.black",
  "res:/dx9/model/celestial/sun/sun_pink_hazy_01a.black",
  "res:/dx9/model/celestial/sun/sun_pink_sun_small_01b.black",
  "res:/dx9/model/celestial/sun/sun_purple_sun_01a.black",
  "res:/dx9/model/celestial/sun/sun_white_01b.black",
  "res:/dx9/model/celestial/sun/sun_white_tiny_01b.black",
  "res:/dx9/model/celestial/sun/sun_yellow_01c.black",
  "res:/dx9/model/celestial/sun/sun_yellow_small_01b.black",
  "res:/dx9/model/celestial/wormhole/shipmass/wormhole_shipmass_large_01a.black",
  "res:/dx9/model/celestial/wormhole/spatialrift.black",
  "res:/dx9/model/celestial/wormhole/wormhole.black",
  "res:/dx9/model/worldobject/cloud/booster/cloud4_fallback.black",
  "res:/dx9/model/worldobject/cloud/booster/cloud8_fallback.black",
  "res:/dx9/model/worldobject/cloud/gaseuoscloud.black",
  "res:/dx9/model/worldobject/enviroments/env_storm.black",
  "res:/dx9/model/worldobject/planet/iceatmosphere.black",
  "res:/dx9/model/worldobject/planet/sandstormplanet.black",
  "res:/dx9/model/worldobject/planet/shared/fx/population/population_02.black",
  "res:/dx9/model/worldobject/planet/template/gas/p_gasgiant_13.black",
  "res:/dx9/model/worldobject/planet/template/gas/p_gasgiant_21.black",
  "res:/dx9/model/worldobject/planet/template/gas/p_gasgiant_36.black",
  "res:/dx9/model/worldobject/planet/template/ice/p_ice_04.black",
  "res:/dx9/model/worldobject/planet/template/ice/p_ice_24.black",
  "res:/dx9/model/worldobject/planet/template/ice/p_ice_27.black",
  "res:/dx9/model/worldobject/planet/template/ice/p_ice_43.black",
  "res:/dx9/model/worldobject/planet/template/ice/p_ice_50.black",
  "res:/dx9/model/worldobject/planet/template/ice/p_ice_73.black",
  "res:/dx9/model/worldobject/planet/template/ice/p_ice_81.black",
  "res:/dx9/model/worldobject/planet/template/lava/p_lava_13_s.black",
  "res:/dx9/model/worldobject/planet/template/lava/p_lava_36_s.black",
  "res:/dx9/model/worldobject/planet/template/lava/p_lava_58_s.black",
  "res:/dx9/model/worldobject/planet/template/moon/p_moon_09.black",
  "res:/dx9/model/worldobject/planet/template/moon/p_moon_105.black",
  "res:/dx9/model/worldobject/planet/template/moon/p_moon_27.black",
  "res:/dx9/model/worldobject/planet/template/moon/p_moon_35.black",
  "res:/dx9/model/worldobject/planet/template/moon/p_moon_50.black",
  "res:/dx9/model/worldobject/planet/template/moon/p_moon_73.black",
  "res:/dx9/model/worldobject/planet/template/moon/p_moon_95.black",
  "res:/dx9/model/worldobject/planet/template/ocean/p_ocean_10.black",
  "res:/dx9/model/worldobject/planet/template/ocean/p_ocean_17.black",
  "res:/dx9/model/worldobject/planet/template/sandstorm/p_sandstorm_06.black",
  "res:/dx9/model/worldobject/planet/template/sandstorm/p_sandstorm_14.black",
  "res:/dx9/model/worldobject/planet/template/sandstorm/p_sandstorm_29.black",
  "res:/dx9/model/worldobject/planet/template/sandstorm/p_sandstorm_52.black",
  "res:/dx9/model/worldobject/planet/template/sandstorm/p_sandstorm_74.black",
  "res:/dx9/model/worldobject/planet/template/terrestrial/p_terrestrial_01.black",
  "res:/dx9/model/worldobject/planet/template/terrestrial/p_terrestrial_08.black",
  "res:/dx9/model/worldobject/planet/template/terrestrial/p_terrestrial_19.black",
  "res:/dx9/model/worldobject/planet/template/terrestrial/p_terrestrial_30.black",
  "res:/dx9/model/worldobject/planet/template/terrestrial/p_terrestrial_38.black",
  "res:/dx9/model/worldobject/planet/template/terrestrial/p_terrestrial_53.black",
  "res:/dx9/model/worldobject/planet/template/terrestrial/p_terrestrial_76.black",
  "res:/dx9/model/worldobject/planet/template/terrestrial/p_terrestrial_98.black",
  "res:/dx9/model/worldobject/planet/template/thunder/p_thunder_17.black",
  "res:/dx9/model/worldobject/planet/template_hi/gas/p_gasgiant_06.black",
  "res:/dx9/model/worldobject/planet/template_hi/gas/p_gasgiant_29.black",
  "res:/dx9/model/worldobject/planet/template_hi/gas/p_gasgiant_37.black",
  "res:/dx9/model/worldobject/planet/template_hi/gas/p_gasgiant_52.black",
  "res:/dx9/model/worldobject/planet/template_hi/ice/p_ice_21.black",
  "res:/dx9/model/worldobject/planet/template_hi/ice/p_ice_43.black",
  "res:/dx9/model/worldobject/planet/template_hi/ice/p_ice_59.black",
  "res:/dx9/model/worldobject/planet/template_hi/ice/p_ice_66.black",
  "res:/dx9/model/worldobject/planet/template_hi/lava/p_lava_06_s.black",
  "res:/dx9/model/worldobject/planet/template_hi/lava/p_lava_14_s.black",
  "res:/dx9/model/worldobject/planet/template_hi/lava/p_lava_29_s.black",
  "res:/dx9/model/worldobject/planet/template_hi/lava/p_lava_52_s.black",
  "res:/dx9/model/worldobject/planet/template_hi/ocean/p_ocean_09.black",
  "res:/dx9/model/worldobject/planet/template_hi/plasma/p_plasma_04.black",
  "res:/dx9/model/worldobject/planet/template_hi/plasma/p_plasma_11.black",
  "res:/dx9/model/worldobject/planet/template_hi/sandstorm/p_sandstorm_21.black",
  "res:/dx9/model/worldobject/planet/template_hi/sandstorm/p_sandstorm_29.black",
  "res:/dx9/model/worldobject/planet/template_hi/sandstorm/p_sandstorm_44.black",
  "res:/dx9/model/worldobject/planet/template_hi/sandstorm/p_sandstorm_48.black",
  "res:/dx9/model/worldobject/planet/template_hi/sandstorm/p_sandstorm_67.black",
  "res:/dx9/model/worldobject/planet/template_hi/shattered/p_shattered_05.black",
  "res:/dx9/model/worldobject/planet/template_hi/terrestrial/p_terrestrial_15.black",
  "res:/dx9/model/worldobject/planet/template_hi/terrestrial/p_terrestrial_22.black",
  "res:/dx9/model/worldobject/planet/template_hi/terrestrial/p_terrestrial_45.black",
  "res:/dx9/model/worldobject/planet/template_hi/terrestrial/p_terrestrial_53.black",
  "res:/dx9/model/worldobject/planet/template_hi/terrestrial/p_terrestrial_68.black",
  "res:/dx9/model/worldobject/planet/template_hi/terrestrial/p_terrestrial_91.black",
  "res:/dx9/model/worldobject/planet/template_hi/thunder/p_thunder_16.black",
  "res:/dx9/model/worldobject/sun/blue_small.black",
  "res:/dx9/model/worldobject/sun/pink_hazy.black",
  // Shared effects, hangars, controllers (164)
  "res:/dx9/model/controller/solarsystemdata_visualmanifestation/ctrl_hangar_corruption_01a.black",
  "res:/dx9/model/controller/solarsystemdata_visualmanifestation/ctrl_hangar_suppression_01a.black",
  "res:/dx9/model/controller/solarsystemdata_visualmanifestation/ctrl_jumpgate_corruption_01a.black",
  "res:/dx9/model/controller/solarsystemdata_visualmanifestation/ctrl_jumpgate_suppression_01a.black",
  "res:/dx9/model/controller/solarsystemdata_visualmanifestation/ctrl_stationexterior_corruption_01a.black",
  "res:/dx9/model/controller/solarsystemdata_visualmanifestation/ctrl_stationexterior_suppression_01a.black",
  "res:/dx9/model/hangar/air/airh1/effects/airh1_clouds_high_activity_01a.black",
  "res:/dx9/model/hangar/air/airh1/effects/airh1_clouds_medium_activity_01a.black",
  "res:/dx9/model/hangar/air/airh1/effects/airh1_fx.black",
  "res:/dx9/model/hangar/air/airh1/effects/airh1_shiptraffic_low.black",
  "res:/dx9/model/hangar/air/airh2/effects/adverts/air_1x2_jobcreator_curved_01b.black",
  "res:/dx9/model/hangar/air/airh2/effects/adverts/plug/advertloader_1x2_01d_curved.black",
  "res:/dx9/model/hangar/air/airh2/effects/airh2_traffic.black",
  "res:/dx9/model/hangar/amarr/ah1/effects/ah1_propaganda_01a.black",
  "res:/dx9/model/hangar/amarr/ah1/effects/ah1_smoke.black",
  "res:/dx9/model/hangar/amarr/ah1/effects/ah1_triglavian_exitlights_fx_01a.black",
  "res:/dx9/model/hangar/caldari/ch1/effects/ch1_controller.black",
  "res:/dx9/model/hangar/caldari/ch1/effects/ch1_smoke.black",
  "res:/dx9/model/hangar/caldari/ch1/effects/ch1_triglavian_exitlights_fx_01a.black",
  "res:/dx9/model/hangar/caldari/ch1/effects/ch1_undock_fx_01a.black",
  "res:/dx9/model/hangar/caldari/chjita/effects/chjita_center_weekend_01a.black",
  "res:/dx9/model/hangar/caldari/chjita/effects/chjita_centerplatformsmoke_med_activity_01a.black",
  "res:/dx9/model/hangar/caldari/chjita/effects/chjita_drone_traffic_low_activity_01a.black",
  "res:/dx9/model/hangar/caldari/chjita/effects/chjita_miniads_highactivity_01a.black",
  "res:/dx9/model/hangar/caldari/chjita/effects/chjita_shipspinningfireworks_01a.black",
  "res:/dx9/model/hangar/caldari/chjita/effects/chjita_traffic_medium.black",
  "res:/dx9/model/hangar/gallente/gh1/effects/gh1_controller.black",
  "res:/dx9/model/hangar/gallente/gh1/effects/gh1_smoke.black",
  "res:/dx9/model/hangar/gallente/gh1/effects/gh1_suppression_01a_loader.black",
  "res:/dx9/model/hangar/gallente/gh1/effects/gh1_veles_fx_01a.black",
  "res:/dx9/model/hangar/generic/capital/gench1/effects/shiplightrig.black",
  "res:/dx9/model/hangar/generic/standard/gensh1/effects/shiplightrig.black",
  "res:/dx9/model/hangar/minmatar/mh1/effects/mh1_fire.black",
  "res:/dx9/model/hangar/minmatar/mh1/effects/mh1_perun_fx_01a.black",
  "res:/dx9/model/hangar/minmatar/mh1/effects/mh1_svarog_fx_01a.black",
  "res:/dx9/model/hangar/minmatar/mh1/effects/mh1_triglavian_fx_01a.black",
  "res:/dx9/model/hangar/minmatar/mh1/mh1_scene.black",
  "res:/dx9/model/hangar/modular/air/modularkit/platform/mairpl_s_01a/effects/mairpl_s_01a_potato_fx.black",
  "res:/dx9/model/hangar/modular/deathless/mdeha03/effects/mdeha03_guristas_fx_01a.black",
  "res:/dx9/model/hangar/modular/deathless/modularkit/exo/fx/mdeex_m_15a_fx_01a.black",
  "res:/dx9/model/hangar/modular/deathless/modularkit/platform/mdepl_m_01a/effects/mdepl_m_01a_fx_01a.black",
  "res:/dx9/model/hangar/modular/generic/capital/mgenh_ch01/effects/mgenh_ch01_fx_01a.black",
  "res:/dx9/model/hangar/modular/generic/ceiling/mgenh_ce01/effects/mgenh_ce01_fx_01a.black",
  "res:/dx9/model/hangar/modular/generic/groundbase/mgenh_gb01/fx/mgenh_gb01_traffic.black",
  "res:/dx9/model/hangar/modular/generic/minihangar/mgenh_mh01/effects/mgenh_firegroup_01a_heavy.black",
  "res:/dx9/model/hangar/modular/generic/platform/mgenh_pl01/effects/mgenh_pl01_firegroup_heavy_fx_01a.black",
  "res:/dx9/model/hangar/modular/jove/mjha01/effects/js4_hangar_lightsource_01a.black",
  "res:/dx9/model/hangar/modular/scene/deathless_hangar_scene_01.black",
  "res:/dx9/model/hangar/modular/shared/3d_hologram/msh_hg01/fx/msh_hg01_fx_01a.black",
  "res:/dx9/model/hangar/shared/automabob/cargobob/cargobob_gallente_fx_01a.black",
  "res:/dx9/model/hangar/shared/docker/docker_lightrig_01a.black",
  "res:/dx9/model/hangar/shared/docker/multieffect_depthoffield.black",
  "res:/dx9/model/hangar/shared/fx/drones/dronemesh/firebob_amarr_mini_01a.black",
  "res:/dx9/model/hangar/shared/fx/drones/dronemesh/firebob_gallente_mini_01a.black",
  "res:/dx9/model/hangar/shared/fx/drones/dronemesh/firebob_minmatar_mini_01a.black",
  "res:/dx9/model/hangar/shared/fx/drones/dronemesh/hoverdrone_deathless_01a.black",
  "res:/dx9/model/hangar/shared/fx/drones/dronemesh/hoverdrone_gallente_01a.black",
  "res:/dx9/model/hangar/shared/fx/drones/firebob_01a_mini.black",
  "res:/dx9/model/hangar/shared/fx/drones/propagation_repairdronerandom_01a_subcapital.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/automabob/socket_automaspotlighttrain_at1_01a.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/firstshipboarding_climax_angt1_lightrig.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/firstshipboarding_climax_boxsmall_lightrig.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/firstshipboarding_climax_small_lightrig.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/firstshipboarding_climax_tallxlarge_lightrig.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/firstshipboarding_gas_hangar_automagic_viewanglebased_01a.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/firstshipboarding_reveal_small_lightrig.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/firstshipboarding_tease_ct1_lightrig.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/firstshipboarding_tease_medium_large_lightrig.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/firstshipboarding_tease_tallmedium_large_lightrig.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/fsb_propagation_gas_hangar_automagic_caldari_01a.black",
  "res:/dx9/model/hangar/shared/fx/firstshipboarding/fsb_propagation_gas_hangar_automagic_minmatar_01a.black",
  "res:/dx9/model/hangar/shared/fx/holodockstate/upwell_minihangar_dockstate_player.black",
  "res:/dx9/model/hangar/shared/fx/propagation_gas_hangar_automagic_01a.black",
  "res:/dx9/model/hangar/shared/fx/propagation_undockcancelled_exhaust_automagic_01a.black",
  "res:/dx9/model/hangar/shared/fx/shipmaterialization/materialization_ov_01a_skinned.black",
  "res:/dx9/model/hangar/shared/fx/shipmaterialization/materialization_ov_01b_reversed.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/caldari_navy_1x1_01b.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/caldari_navy_1x1_01d.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/caldari_navy_1x1_01g_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/concord_1x1_atlas_03a.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/eifyr_implant_1x1_01a_hangar_smallplatform.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/freedomextension_1x1_01a_hangar_smallplatform.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/impro_1x1_01a.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/jitadistrict_dcm_1x1_01a.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/jitadistrict_hypernet_1x1_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/jitanumbers_1x1_atlas_02a.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/materialacq_1x1_01b_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/ore_1x_01a.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/ore_1x_01d.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/ore_1x_01e_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/pirate/angels_1x1_domination_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/pirate/guristas_1x1_currencyexchange_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/pirate/pirates_1x1_mindclash_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/promptdelivery_1x1_01a.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/scope_1x1_atlas_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/shortterm/shortterm_1x1_atlas_02a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/theleisurecorp_1x1_01a_hangar_smallplatform.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/topdown_1x1_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/uw_research_1x1_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x1/uw_vorton_1x1_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/air_1x2_02a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/caldarinavy_1x2_atlas_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/edencom_1x2_01a.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/freedom_extension_1x2_01a_hangar_smallplatform.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/jita_logo_1x2_atlas_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/modernfinances_1x2_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/nurtura_1x2_01a.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/pirate/angel_1x2_01a_dramiel_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/pirate/deathless_1x2_innovation_02a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/pirate/guristas_1x2_implants_02a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/pkn_1x2_01a.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/pkn_1x2_atlas_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/research_labs_1x2_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/shortterm/shortterm_1x2_02a.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/shortterm/shortterm_1x2_upwellonly_01a_hangar_smallplatform.black",
  "res:/dx9/model/shared/fx/advertisement/1x2/upwell_moonmining_1x2_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/1x6/pirate/pirate_1x6_mindflood_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/3d_complex/3d_chemaltech_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/3d_complex/3d_genolution_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/3d_complex/3d_khanid_noparticles_01a.black",
  "res:/dx9/model/shared/fx/advertisement/3d_complex/3d_quafelogo_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/3d_simple/jita_logo_01a.black",
  "res:/dx9/model/shared/fx/advertisement/3x4/amarr_3x4_fc_01a.black",
  "res:/dx9/model/shared/fx/advertisement/3x4/gallente_3x4_fc_01a.black",
  "res:/dx9/model/shared/fx/advertisement/3x4/shortterm/caldari_3x4_shortterm_01a.black",
  "res:/dx9/model/shared/fx/advertisement/6x1/caldarinavy_6x1_01a_hangar_smallplatform.black",
  "res:/dx9/model/shared/fx/advertisement/6x1/chemaltech_6x1_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/6x1/jitalogo_6x1_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/6x1/matigusushi_6x1_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/6x1/pirate/angels_6x1_innovation_01a_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/6x1/sinfinamondo_6x1_atlas_01a.black",
  "res:/dx9/model/shared/fx/advertisement/ad_loader/ad_loader_3d_complex_01b_upwell_hangar.black",
  "res:/dx9/model/shared/fx/advertisement/ad_loader/plug/plug_ad_loader_1x2_00a_source_caldari_navy.black",
  "res:/dx9/model/shared/fx/advertisement/ad_loader/plug/plug_ad_loader_6x1_00a_source_caldari_navy.black",
  "res:/dx9/model/shared/fx/coolantsteam_01a.black",
  "res:/dx9/model/shared/fx/debris/debrisexplodeandgo_01a/prefab/debrisexplodeandgo_01_dungeon_10000m.black",
  "res:/dx9/model/shared/fx/debris/debrisexplodeandgo_02a/prefab/debrisexplodeandgo_02_dungeon_8000m.black",
  "res:/dx9/model/shared/fx/gas/propagation_frigate_gas_01a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/blue_straightholopiece_02a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/orange_straightholopiece_01a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/prefabs/prefab_blue_02a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/prefabs/prefab_orange_03a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/prefabs/prefab_orange_1x8_01a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/prefabs/prefab_red_04a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/prefabs/prefab_teal_1x4_01a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/prefabs/prefab_yellow_1x4_01b.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/red_curvedcorner_01a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/red_straightholopiece_02a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/teal_detailedholopiece_02a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/yellow_cornerholopiece_02a.black",
  "res:/dx9/model/shared/fx/hologram/holopanels/yellow_straightholopiece_01a.black",
  "res:/dx9/model/shared/fx/pulse_line.black",
  "res:/dx9/model/shared/fx/smartlightsets/caldari_primaryspotlight_01a.black",
  "res:/dx9/model/shared/fx/smartlightsets/gallente_structuresmartlights_01a.black",
  "res:/dx9/model/shared/fx/smoke_and_fire/mvramp_particle_smoke_01e_intermittent_01a.black",
  "res:/dx9/model/shared/fx/sparks/sparkplacer_nogravity_01a.black",
  "res:/dx9/model/shared/fx/standalonert/explodebris/rt_debrisexplodeandgo_05a.black",
  "res:/dx9/model/shared/fx/standalonert/gas/mv_particle_gas_white_01a.black",
  "res:/dx9/model/shared/fx/standalonert/lighting/lightcaster/lightcaster_blue_01a.black",
  "res:/dx9/model/shared/fx/standalonert/lighting/lightcaster/lightcaster_red_flickering_01a.black",
  "res:/dx9/model/shared/fx/standalonert/lighting/pointlight/pointlight_flickering_teal_01a.black",
  "res:/dx9/model/shared/fx/standalonert/lighting/pointlight_ambient/pointlight_ambient_orange_01a.black",
  "res:/dx9/model/shared/fx/standalonert/smoke/mv_particle_smoke_greendiffuse_slow_01a.black",
  "res:/dx9/model/shared/fx/standalonert/smoke/mv_particle_smoke_silky_01a_intermittent.black",
  // Curves (7)
  "res:/curve/generic/selectionhighlight.black",
  "res:/dx9/model/curves/activation.black",
  "res:/dx9/model/curves/building.black",
  "res:/dx9/model/curves/deactivation.black",
  "res:/dx9/model/curves/generic_10sec_0_to_1.black",
  "res:/dx9/model/curves/generic_10sec_1_to_0.black",
  "res:/dx9/model/curves/teardown.black",
  // Particle systems (126)
  "res:/fisfx/environment/particlecloud/particlecloud_01b.black",
  "res:/fisfx/environment/particlecloud/particlecloud_01c.black",
  "res:/fisfx/environment/particlecloud/particlecloud_01e.black",
  "res:/fisfx/environment/particlecloud/particlecloud_100k_flat_01a.black",
  "res:/fisfx/environment/particlecloud/particlecloud_100k_sphere_01a.black",
  "res:/fisfx/environment/particlecloud/particlecloud_30km_01a.black",
  "res:/fisfx/environment/particlecloud/particlecloud_30km_01b.black",
  "res:/fisfx/environment/particlecloud/particlecloud_30km_04a.black",
  "res:/fisfx/environment/particlecloud/particlecloud_30km_04b.black",
  "res:/fisfx/environment/particlecloud/particlecloud_donut_01b.black",
  "res:/fisfx/environment/particlecloud/particlecloud_electric_small_03a.black",
  "res:/fisfx/environment/particlecloud/particlecloud_thunder_01b.black",
  "res:/fisfx/environment/particlecloud/particlecloud_thunder_large_01c.black",
  "res:/fisfx/environment/particlecloud/particlecloud_tripoint_01a.black",
  "res:/fisfx/environment/particlecloud/spreading/spreading_cloud_yellow_fx_01a.black",
  "res:/fisfx/environment/particlecloud/staticcloud_01b.black",
  "res:/fisfx/environment/particlecloud/staticcloud_01e.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_curved_blue_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_curved_brown_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_curved_dark_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_curved_darkbluegreen_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_curved_green_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_curved_orange_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_curved_pinkdarkred_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_disk_blue_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_disk_bluered_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_disk_brown_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_disk_dark_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_disk_green_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_disk_orange_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_disk_pinkpurple_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_sphere_bluered_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_sphere_brown_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_sphere_darkbluegreen_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_sphere_green_01a.black",
  "res:/fisfx/generic/particlecloud/particle_smokecloud_sphere_pinkdarkred_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_caustic_green_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_caustic_red_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_caustic_teal_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_caustic_tealpurple_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_caustic_yellowblue_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_caustic_yellowgray_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_rayblob_red_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_rayblob_reddark_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_rayblob_teal_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_rayblob_tealpurple_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_rayblob_yellowblue_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_rayblob_yellowgray_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_smoke_red_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_smoke_reddark_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_smoke_tealpurple_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_smoke_yellowgray_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_smokeray_green_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_smokeray_reddark_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_smokeray_tealpurple_01a.black",
  "res:/fisfx/generic/particlecloud/particlecloud_sphere_smokeray_yellowblue_01a.black",
  "res:/fisfx/gpuparticles/system.black",
  "res:/fisfx/nearfield/nf_abyssal_basic_s1_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_caustictoxin_s1_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_caustictoxin_s2_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_caustictoxin_s3_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_darkness_s2_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_darkness_s3_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_electricstorm_s2_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_electricstorm_s3_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_infernal_s1_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_infernal_s2_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_infernal_s3_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_xenongas_s1_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_xenongas_s2_01a.black",
  "res:/fisfx/nearfield/nf_abyssal_xenongas_s3_01a.black",
  "res:/fisfx/nearfield/nf_basicclouds_s1_01a.black",
  "res:/fisfx/nearfield/nf_blueclouds_s1_01a.black",
  "res:/fisfx/nearfield/nf_blueclouds_s3_01a.black",
  "res:/fisfx/nearfield/nf_event_wintersnow_s1_01a.black",
  "res:/fisfx/nearfield/nf_event_wintersnow_s2_02a.black",
  "res:/fisfx/nearfield/nf_morenoticeablebasic_01a.black",
  "res:/fisfx/nearfield/nf_redclouds_s3_01a.black",
  "res:/fisfx/nearfield/nf_sun_s1_01a.black",
  "res:/fisfx/nearfield/nf_triglavian_invasion_s1_01a.black",
  "res:/fisfx/nearfield/nf_triglavian_invasion_s3_01a.black",
  "res:/fisfx/vdb/infinite/vdb_infinite_dungeons_01a.black",
  "res:/fisfx/vdb/infinite/vdb_infinite_dungeons_02a.black",
  "res:/fisfx/vdb/unique/drifteraffectedgate/vdb_dag_01b.black",
  "res:/fisfx/vdb/unique/drifteraffectedgate/vdb_loadbydistance_dag_01b.black",
  "res:/fisfx/vdb/unique/swirl/swirl_03a.black",
  "res:/fisfx/vdb/unique/vdb_deathlesshangar_01a.black",
  "res:/fisfx/vdb/unique/zarzakh/zarzakh_01a.black",
  "res:/fisfx/vdb/unique/zarzakh/zarzakh_station_01a.black",
  "res:/fisfx/vdb/unique/zarzakh/zarzakh_station_01b.black",
  "res:/fisfx/vdb/worldobjectcloud2/celestialplaneset_01/celestialplane_01_orangebrown.black",
  "res:/fisfx/vdb/worldobjectcloud2/celestialplaneset_01/celestialplane_02_greenblue.black",
  "res:/fisfx/vdb/worldobjectcloud2/celestialplaneset_01/celestialplane_02_tealorangemulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/celestialplaneset_01/celestialplane_03_orangebrown.black",
  "res:/fisfx/vdb/worldobjectcloud2/celestialplaneset_01/celestialplane_03_purpleorangemulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/celestialplaneset_01/celestialplane_04_orangebrown.black",
  "res:/fisfx/vdb/worldobjectcloud2/celestialplaneset_01/celestialplane_04_purpleorangemulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/celestialplaneset_01/celestialplane_04_tealorangemulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/celestialplaneset_01/celestialplane_05a_redorange.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_01a_brownred.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_01a_redbrown.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_01a_redgray.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_02a_brownred.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_02a_graybrown.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_02a_greenpurplemulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_03a_blue.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_03a_greenpurplemulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_04a_brownred.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_04a_greenpurplemulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_04a_redbrown.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_05a_graybrown.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_05a_greenpurplemulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_05a_redgray.black",
  "res:/fisfx/vdb/worldobjectcloud2/silkset_01/silk_06a_greenpurplemulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/spheroidset_01/spheroid_01a_pinkbrownmulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/spheroidset_01/spheroid_01a_purplepinkmulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/spheroidset_01/spheroid_01a_redorange.black",
  "res:/fisfx/vdb/worldobjectcloud2/spheroidset_01/spheroid_02a_purplepinkbluemulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/spheroidset_01/spheroid_02a_purplepinkmulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/spheroidset_01/spheroid_02a_yellowgreen.black",
  "res:/fisfx/vdb/worldobjectcloud2/spheroidset_01/spheroid_03a_purplepinkmulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/spheroidset_01/spheroid_04a_darkblue.black",
  "res:/fisfx/vdb/worldobjectcloud2/spheroidset_01/spheroid_04a_purplepinkmulti.black",
  "res:/fisfx/vdb/worldobjectcloud2/spheroidset_01/spheroid_04a_redorange.black",
  "res:/fisfx/vds/specialcases/vds_trail_fire_01a_rorqual.black",
  "res:/fisfx/vds/specialcases/visualdamagecontroller_rorqual.black",
  // Effects (238)
  "res:/dx9/model/effect/orbitalbombardment/s/em.black",
  "res:/dx9/model/effect/orbitalbombardment/s/em_lo.black",
  "res:/dx9/model/effect/orbitalbombardment/s/hybrid.black",
  "res:/dx9/model/effect/orbitalbombardment/s/hybrid_lo.black",
  "res:/dx9/model/effect/orbitalbombardment/s/laser.black",
  "res:/dx9/model/effect/orbitalbombardment/s/laser_lo.black",
  "res:/dx9/model/sprite/maproutesprite.black",
  "res:/dx9/model/sprite/proberoutesprite.black",
  "res:/fisfx/_helper_/demomode/mining_demo_01a.black",
  "res:/fisfx/_helper_/mesheffects/tr2mesharea_texturecolor_01a.black",
  "res:/fisfx/_helper_/skins/blackfriday_skin_fx.black",
  "res:/fisfx/_helper_/unitobjects/evechildmesh_unitsphere10k.black",
  "res:/fisfx/celestial/spatialrift_rt_01a.black",
  "res:/fisfx/celestial/spatialrift_rt_01b.black",
  "res:/fisfx/celestial/spatialrift_rt_01c.black",
  "res:/fisfx/celestial/spatialrift_rt_01d.black",
  "res:/fisfx/cloaking/multieffect/cloakeffectchild_cloak_01a.black",
  "res:/fisfx/cloaking/multieffect/cloakeffectchild_decloak_01a.black",
  "res:/fisfx/cloaking/multieffect/cloaking_cloak_ov_01a.black",
  "res:/fisfx/cloaking/multieffect/cloaking_cloak_ov_01a_skinned.black",
  "res:/fisfx/cloaking/multieffect/cloaking_decloak_ov_01a.black",
  "res:/fisfx/cloaking/multieffect/cloaking_decloak_ov_01a_skinned.black",
  "res:/fisfx/deployable/cynobeacon_rt_t1a.black",
  "res:/fisfx/deployable/cynobeaconbo_rt_t1a.black",
  "res:/fisfx/deployable/cynobeacondeployable_t1a.black",
  "res:/fisfx/environment/aoe/aoe_bioluminescence_30k_rt_01a.black",
  "res:/fisfx/environment/aoe/aoe_bioluminescence_80k_rt_01a.black",
  "res:/fisfx/environment/aoe/aoe_bioluminescence_ov_01a_skinned.black",
  "res:/fisfx/environment/aoe/aoe_causticwave_80k_rt_01a.black",
  "res:/fisfx/environment/aoe/aoe_filament_10k_rt_01a.black",
  "res:/fisfx/environment/aoe/aoe_filament_10k_rt_01b.black",
  "res:/fisfx/environment/aoe/aoe_filament_30k_rt_01a.black",
  "res:/fisfx/environment/aoe/aoe_filament_ov_01a_skinned.black",
  "res:/fisfx/environment/aoe/aoe_gasdirectional_blue_30k_rt_01a.black",
  "res:/fisfx/environment/aoe/aoe_pulsesphere_80k_rt_01a.black",
  "res:/fisfx/environment/asteroid/asteroiddissolve_ace_01a.black",
  "res:/fisfx/environment/asteroid/asteroidoverlay_01a_skinned.black",
  "res:/fisfx/environment/backgroundflare/backgroundflare_orange_01a.black",
  "res:/fisfx/environment/boundary/boundary_bubble.black",
  "res:/fisfx/environment/boundary/boundary_damage_ov_01a.black",
  "res:/fisfx/environment/boundary/boundary_damage_rt_01a.black",
  "res:/fisfx/environment/boundary/boundary_zarzakh_damage_ov_01a_skinned.black",
  "res:/fisfx/environment/celestial/multieffect/small_blue_star_flickering_multieffect.black",
  "res:/fisfx/environment/celestial/multieffect/small_blue_star_stages_multieffect.black",
  "res:/fisfx/environment/cloudcover/cc_abyssal_caustictoxin_s3_01a.black",
  "res:/fisfx/environment/cloudcover/cc_abyssal_infernal_s3_01a.black",
  "res:/fisfx/environment/cloudcover/cc_abyssal_xenongas_s3_01a.black",
  "res:/fisfx/environment/cloudcover/cc_env_cloudring_01a.black",
  "res:/fisfx/environment/cloudcover/cc_env_dust_devil_01a.black",
  "res:/fisfx/environment/cloudcover/cc_env_ghostworld_01a.black",
  "res:/fisfx/environment/cloudcover/cc_env_hell_01a.black",
  "res:/fisfx/environment/cloudcover/cc_env_icefield_01a.black",
  "res:/fisfx/environment/cloudcover/cc_env_radon_01a.black",
  "res:/fisfx/environment/cloudcover/cc_env_storm_01a.black",
  "res:/fisfx/environment/cloudcover/cc_kspace_darkmatterfield_boundary_01a.black",
  "res:/fisfx/environment/cloudcover/cc_kspace_electricstorm_core_01a.black",
  "res:/fisfx/environment/cloudcover/cc_kspace_gammarayafterglow_boundary_01a.black",
  "res:/fisfx/environment/cloudcover/cc_kspace_plasmafirestorm_boundary_01a.black",
  "res:/fisfx/environment/cloudcover/cc_kspace_plasmafirestorm_core_01a.black",
  "res:/fisfx/environment/cloudcover/cc_kspace_winterstorm_boundary_01a.black",
  "res:/fisfx/environment/cloudcover/cc_kspace_winterstorm_core_01a.black",
  "res:/fisfx/environment/cloudcover/cc_triglavian _invasion_s1_01a.black",
  "res:/fisfx/environment/cloudcover/cc_triglavian _invasion_s4_01a.black",
  "res:/fisfx/environment/holographicdungeon/holodungeon_planet_intaki_01a.black",
  "res:/fisfx/environment/holographicdungeon/holographicdungeon_rt_01a.black",
  "res:/fisfx/environment/lightning/lightning_huge_01.black",
  "res:/fisfx/environment/phasedobject/goldenglitteroverlay_01a.black",
  "res:/fisfx/environment/phasedobject/phased_cloaked_intosphere_01a.black",
  "res:/fisfx/environment/phasedobject/phased_cloaked_outofsphere_01a.black",
  "res:/fisfx/environment/phasedobject/phased_ferrofluiderosion_phasein_01a.black",
  "res:/fisfx/environment/phasedobject/phased_ferrofluiderosion_phasein_01a_skinned.black",
  "res:/fisfx/environment/phasedobject/phased_ferrofluiderosion_phaseout_01a.black",
  "res:/fisfx/environment/portal/triglavian_portal_01b.black",
  "res:/fisfx/environment/unique/col/col_cloud_01a.black",
  "res:/fisfx/environment/unique/lightstreams/lightstreams_colors_01a.black",
  "res:/fisfx/environment/unique/spacetear/spacerift_01a.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_1200.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_150.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_15000.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_150_4m.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_1600.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_1600_4m.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_1600_4m_damped.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_3500.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_3500_4m.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_50000.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_800.black",
  "res:/fisfx/explosion/fire/wreckfire_generic_800_4m.black",
  "res:/fisfx/explosion/holographic/ecx_holographic_large_01a.black",
  "res:/fisfx/explosion/holographic/ecx_holographic_medium_01a.black",
  "res:/fisfx/explosion/holographic/ecx_holographic_xl_01a.black",
  "res:/fisfx/generic/bubble/bloodraider_forcefield_01a.black",
  "res:/fisfx/generic/bubble/disruption_bubble_dynscale_01a.black",
  "res:/fisfx/generic/bubble/drifterbubble_01a.black",
  "res:/fisfx/generic/camera_attachment/cameraattachmenttest.black",
  "res:/fisfx/generic/camera_attachments/camera_distortion_01a.black",
  "res:/fisfx/generic/energy_source/bloodraider_energysource_01a.black",
  "res:/fisfx/generic/forcefield/posforcefield.black",
  "res:/fisfx/generic/overlays/construction.black",
  "res:/fisfx/generic/overlays/construction_skinned.black",
  "res:/fisfx/generic/overlays/deathless_fob_cloak_01a_skinned.black",
  "res:/fisfx/generic/overlays/teardown_skinned.black",
  "res:/fisfx/generic/overlays/triglavian_materialization_ov_01a.black",
  "res:/fisfx/generic/overlays/triglavian_small_materialization_ov_01a.black",
  "res:/fisfx/generic/overlays/triglavian_worldarccloak_01a_skinned.black",
  "res:/fisfx/generic/propagation/propagator_lightningstrike_01a.black",
  "res:/fisfx/generic/smoke/smoke_containers.black",
  "res:/fisfx/generic/sparks/constructionsparks_01a.black",
  "res:/fisfx/generic/tractor_beam/beam_collect.black",
  "res:/fisfx/generic/warp_disruption/mobile_warp_disruption_bountymonitor.black",
  "res:/fisfx/generic/warp_disruption/warp_disruption_field_generator.black",
  "res:/fisfx/generic/warp_disruption/warp_disruption_probe.black",
  "res:/fisfx/jump/cyno_jump/cyno_jump_in.black",
  "res:/fisfx/jump/cyno_jump/cyno_jump_in_bo.black",
  "res:/fisfx/jump/cyno_jump/cyno_jump_out.black",
  "res:/fisfx/jump/cyno_jump/cyno_jump_out_bo.black",
  "res:/fisfx/jump/jumpgates/tunnel.black",
  "res:/fisfx/jump/warp/warp_glow.black",
  "res:/fisfx/jump/warp/warp_in.black",
  "res:/fisfx/jump/warp/warp_in_glow.black",
  "res:/fisfx/jump/warp/warp_in_noglow.black",
  "res:/fisfx/jump/warp/warp_out.black",
  "res:/fisfx/jump/warp/warp_out_start.black",
  "res:/fisfx/jump/wormholes/transition.black",
  "res:/fisfx/lensflare/abyssal_black.black",
  "res:/fisfx/lensflare/abyssal_blue.black",
  "res:/fisfx/lensflare/abyssal_dark.black",
  "res:/fisfx/lensflare/abyssal_green.black",
  "res:/fisfx/lensflare/abyssal_orange.black",
  "res:/fisfx/lensflare/abyssal_pink.black",
  "res:/fisfx/lensflare/abyssal_purple.black",
  "res:/fisfx/lensflare/abyssal_red.black",
  "res:/fisfx/lensflare/abyssal_white.black",
  "res:/fisfx/lensflare/abyssal_yellow.black",
  "res:/fisfx/lensflare/blue.black",
  "res:/fisfx/lensflare/blue_small.black",
  "res:/fisfx/lensflare/blue_sun.black",
  "res:/fisfx/lensflare/orange.black",
  "res:/fisfx/lensflare/orange_radiating.black",
  "res:/fisfx/lensflare/orange_sun.black",
  "res:/fisfx/lensflare/pink_hazy.black",
  "res:/fisfx/lensflare/pink_sun_small.black",
  "res:/fisfx/lensflare/purple_sun.black",
  "res:/fisfx/lensflare/purple_sun_dimmed.black",
  "res:/fisfx/lensflare/red.black",
  "res:/fisfx/lensflare/sun_kspace_triglavian_01a_fromblue.black",
  "res:/fisfx/lensflare/sun_kspace_triglavian_01b_fromyellow.black",
  "res:/fisfx/lensflare/white.black",
  "res:/fisfx/lensflare/white_tiny.black",
  "res:/fisfx/lensflare/yellow.black",
  "res:/fisfx/lensflare/yellow_small.black",
  "res:/fisfx/module/controller/ctrl_remote_defense_module.black",
  "res:/fisfx/module/rapidassembly/deployable/multieffect_rapidassembly_deployable_01a.black",
  "res:/fisfx/module/rapidassembly/deployable/rapidassembly_deployable_fx_01a.black",
  "res:/fisfx/module/rapidassembly/multieffect_rapidassembly_supercarrier_01a.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_linesetbuildlink_01a.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_linesetbuildlink_01a_reversed.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_spawnin_01a.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_supercarrier_battlecruiserfx_01a.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_supercarrier_battlecruiserfx_01a_reversed.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_supercarrier_battleshipfx_01a.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_supercarrier_battleshipfx_01a_reversed.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_supercarrier_cruiserfx_01a.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_supercarrier_cruiserfx_01a_reversed.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_supercarrier_destroyerfx_01a.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_supercarrier_destroyerfx_01a_reversed.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_supercarrier_frigatefx_01a.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_supercarrier_ov_01a.black",
  "res:/fisfx/module/rapidassembly/rapidassembly_supercarrier_ov_01a_reversed_skinned.black",
  "res:/fisfx/postprocess/asteroidfog.black",
  "res:/fisfx/postprocess/bloomexp.black",
  "res:/fisfx/postprocess/bloomvivid.black",
  "res:/fisfx/postprocess/blur.black",
  "res:/fisfx/postprocess/desaturate.black",
  "res:/fisfx/postprocess/distortion.black",
  "res:/fisfx/postprocess/exposure.black",
  "res:/fisfx/postprocess/fadetoblack.black",
  "res:/fisfx/postprocess/icefieldfog.black",
  "res:/fisfx/postprocess/taa.black",
  "res:/fisfx/scanner/background.black",
  "res:/fisfx/scanner/volumescanner_01a.black",
  "res:/fisfx/ship/boarding/evemultieffect_playershipboarding_01a.black",
  "res:/fisfx/ship/boarding/extragas_npe_01a.black",
  "res:/fisfx/ship/boarding/extragas_npe_emitter_01a.black",
  "res:/fisfx/ship/boarding/extragas_npe_transitionsparks_01a.black",
  "res:/fisfx/skinchange/mf_skinchange_01a.black",
  "res:/fisfx/skinchange/skin_change.black",
  "res:/fisfx/skinchange/skin_change_skinned.black",
  "res:/fisfx/skinchange/skin_change_structure.black",
  "res:/fisfx/statefx/asteroid/resourcewars_asteroidstatefx_01a.black",
  "res:/fisfx/statefx/asteroid/resourcewars_asteroidstatefx_ov_01a.black",
  "res:/fisfx/statefx/asteroid/resourcewars_asteroidstatefx_ov_01a_skinned.black",
  "res:/fisfx/structure/moonmining/moon_impact_crater_01.black",
  "res:/fisfx/structure/moonmining/moonmining_surfacecrater_01a.black",
  "res:/fisfx/structure/moonmining/moonmining_surfaceeffect_01a.black",
  "res:/fisfx/travel/abyssal/abyssal_departureplayer_01a.black",
  "res:/fisfx/travel/abyssal/abyssal_jumptunnel_multieffect_01a.black",
  "res:/fisfx/travel/abyssal/abyssal_reentrysplash_01a.black",
  "res:/fisfx/travel/abyssal/abyssal_spacetear_trace_01a.black",
  "res:/fisfx/travel/abyssal/abyssal_spacetear_trace_01b.black",
  "res:/fisfx/travel/abyssal/abyssal_spacetear_trace_pvp_01a.black",
  "res:/fisfx/travel/abyssal/abyssal_tunnelbetween_01a.black",
  "res:/fisfx/travel/abyssal/abyssal_tunneltoandfrom_01a.black",
  "res:/fisfx/travel/kspace/event06_spacetear_trace_01a.black",
  "res:/fisfx/travel/kspace/kspace_cyno_jumptunnel_transitionscene_01a.black",
  "res:/fisfx/travel/kspace/kspace_cynoblackops_jumptunnel_transitionscene_01a.black",
  "res:/fisfx/travel/kspace/kspace_jumptunnel_effect_01b.black",
  "res:/fisfx/travel/kspace/kspace_jumptunnel_multieffect_01b.black",
  "res:/fisfx/travel/kspace/kspace_jumptunnel_transitionscene_01a.black",
  "res:/fisfx/travel/kspace/kspace_omnitrig_jumptunnel_transitionscene_01a.black",
  "res:/fisfx/travel/kspace/spacetear_traceportal_randomdestination/a_11.black",
  "res:/fisfx/travel/kspace/spacetear_traceportal_randomdestination/a_15.black",
  "res:/fisfx/travel/kspace/spacetear_traceportal_randomdestination/a_16.black",
  "res:/fisfx/travel/kspace/spacetear_traceportal_randomdestination/c_05.black",
  "res:/fisfx/travel/kspace/spacetear_traceportal_randomdestination/c_12.black",
  "res:/fisfx/travel/kspace/spacetear_traceportal_randomdestination/c_17.black",
  "res:/fisfx/travel/kspace/spacetear_traceportal_randomdestination/g_06.black",
  "res:/fisfx/travel/kspace/spacetear_traceportal_randomdestination/g_10.black",
  "res:/fisfx/travel/kspace/spacetear_traceportal_randomdestination/m_06.black",
  "res:/fisfx/travel/kspace/spacetear_traceportal_randomdestination/m_14.black",
  "res:/model/effect3/beam laser1.black",
  "res:/model/effect3/jettison.black",
  "res:/model/effect3/jumpdrive_in.black",
  "res:/model/effect3/jumpdrivebo_in.black",
  "res:/model/effect3/jumptunnel.black",
  "res:/model/effect3/laser.black",
  "res:/model/effect3/sleeper_scanner_01.black",
  "res:/model/effect3/sleeper_scanner_overlay_01.black",
  "res:/model/effect3/sleeper_scanner_overlay_01_skinned.black",
  "res:/model/effect3/test2.black",
  "res:/model/effect3/teststretch.black",
  "res:/model/effect3/warpentry.black",
  "res:/model/global/damagelocator.black",
  "res:/model/global/gridsphere.black",
  "res:/model/global/impactdirection.black",
  "res:/model/global/miniball.black",
  "res:/model/global/minibox.black",
  "res:/model/global/minicapsule.black",
  // Scenes, post-process, cameras (196)
  "res:/dx9/default/postprocess.black",
  "res:/dx9/default/ssao.black",
  "res:/dx9/postprocess/environmenttemplate/celestial/env_moon_s1a.black",
  "res:/dx9/postprocess/environmenttemplate/celestial/env_planet_barren_s1a.black",
  "res:/dx9/postprocess/environmenttemplate/celestial/env_planet_gas_s1a.black",
  "res:/dx9/postprocess/environmenttemplate/celestial/env_planet_ice_s1a.black",
  "res:/dx9/postprocess/environmenttemplate/celestial/env_planet_lava_s1a.black",
  "res:/dx9/postprocess/environmenttemplate/celestial/env_planet_oceanic_s1a.black",
  "res:/dx9/postprocess/environmenttemplate/celestial/env_planet_shattered_s1a.black",
  "res:/dx9/postprocess/environmenttemplate/celestial/env_planet_temperate_s1a.black",
  "res:/dx9/postprocess/environmentvolumes/envvol_amarr_home_01a.black",
  "res:/dx9/postprocess/environmentvolumes/envvol_caldari_home_01a.black",
  "res:/dx9/postprocess/environmentvolumes/envvol_cc_base.black",
  "res:/dx9/postprocess/environmentvolumes/envvol_concord_home_01a.black",
  "res:/dx9/postprocess/environmentvolumes/envvol_gallente_home_01a.black",
  "res:/dx9/postprocess/environmentvolumes/envvol_minmatar_home_01a.black",
  "res:/dx9/scene/abyssal/ad01_a_cube.black",
  "res:/dx9/scene/abyssal/ad02_a_cube.black",
  "res:/dx9/scene/abyssal/ad02_b_cube.black",
  "res:/dx9/scene/abyssal/ad03_a_cube.black",
  "res:/dx9/scene/abyssal/ad03_b_cube.black",
  "res:/dx9/scene/abyssal/ad03_c_cube.black",
  "res:/dx9/scene/abyssal/ad04_a_cube.black",
  "res:/dx9/scene/abyssal/ad04_b_cube.black",
  "res:/dx9/scene/abyssal/ad04_c_cube.black",
  "res:/dx9/scene/abyssal/ad05_a_cube.black",
  "res:/dx9/scene/abyssal/ad05_c_cube.black",
  "res:/dx9/scene/abyssal/ad06_a_cube.black",
  "res:/dx9/scene/abyssal/ad06_b_cube.black",
  "res:/dx9/scene/abyssal/ad06_c_cube.black",
  "res:/dx9/scene/asteroidicefield.black",
  "res:/dx9/scene/cameras/cameras_npe_sc01_001_astero_moveback.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/box_ml/climax01_boxship_ml.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/box_ml/reveal01_boxship_ml.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/box_ml/tease01_boxship_ml.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/box_s/reveal01_boxship_s.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/box_xl/reveal02_boxship_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/long_ml/climax01_longship_ml.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/long_ml/tease01_longship_ml.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/long_s/climax01_longship_s.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/long_xl/reveal01_longship_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/long_xl/reveal02_longship_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/tall_ml/boosters01_tallship_ml.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/tall_ml/reveal01_tallship_ml.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/tall_s/boosters01_tallship_s.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/tall_xl/climax01_tallship_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/tall_xl/reveal03_tallship_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/tall_xl/tease02_tallship_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/boosters01_at1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/boosters01_ct1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/boosters01_gt1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/climax01_angt1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/climax01_gt1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/reveal01_gt1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/reveal02_gt1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/reveal02_mt1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/reveal03_ct1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/reveal03_gt1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/tease01_gt1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/tease02_angt1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/titans/tease02_gt1_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/wide_ml/boosters01_wideship_ml.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/wide_ml/reveal02_wideship_ml.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/wide_s/tease01_wideship_s.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/wide_xl/reveal01_wideship_xl.black",
  "res:/dx9/scene/cameras/firstboardingcinematic/wide_xl/reveal03_wideship_xl.black",
  "res:/dx9/scene/event/e01_a_cube.black",
  "res:/dx9/scene/event/e02_a_cube.black",
  "res:/dx9/scene/event/e02_b_cube.black",
  "res:/dx9/scene/event/e03_a_cube.black",
  "res:/dx9/scene/event/e06_a_cube.black",
  "res:/dx9/scene/fitting/fitting.black",
  "res:/dx9/scene/fitting/ghostfitting_01a.black",
  "res:/dx9/scene/fitting/previewammo.black",
  "res:/dx9/scene/fitting/previewturrets.black",
  "res:/dx9/scene/hangar/ship_modelrotationcurve.black",
  "res:/dx9/scene/hangar/ship_modelrotationcurvespinning.black",
  "res:/dx9/scene/hangar/ship_modeltranslationcurve.black",
  "res:/dx9/scene/iconbackground/angel.black",
  "res:/dx9/scene/iconbackground/blueprint.black",
  "res:/dx9/scene/iconbackground/caldari.black",
  "res:/dx9/scene/iconbackground/concord.black",
  "res:/dx9/scene/iconbackground/generic.black",
  "res:/dx9/scene/iconbackground/guristas.black",
  "res:/dx9/scene/iconbackground/jove.black",
  "res:/dx9/scene/iconbackground/minmatar.black",
  "res:/dx9/scene/iconbackground/mordu.black",
  "res:/dx9/scene/iconbackground/ore.black",
  "res:/dx9/scene/iconbackground/rogue.black",
  "res:/dx9/scene/iconbackground/sleeper.black",
  "res:/dx9/scene/iconbackground/soe.black",
  "res:/dx9/scene/iconbackground/triglavian.black",
  "res:/dx9/scene/login_screen.black",
  "res:/dx9/scene/postprocess/character_postprocess.black",
  "res:/dx9/scene/postprocess/defaultlut.black",
  "res:/dx9/scene/postprocess/portraitlut.black",
  "res:/dx9/scene/postprocess/sanshainfest.black",
  "res:/dx9/scene/preview/amarr.black",
  "res:/dx9/scene/preview/angel.black",
  "res:/dx9/scene/preview/concord.black",
  "res:/dx9/scene/preview/gallente.black",
  "res:/dx9/scene/preview/generic.black",
  "res:/dx9/scene/preview/jove.black",
  "res:/dx9/scene/preview/minmatar.black",
  "res:/dx9/scene/preview/ore.black",
  "res:/dx9/scene/preview/other.black",
  "res:/dx9/scene/preview/rogue.black",
  "res:/dx9/scene/preview/sansha.black",
  "res:/dx9/scene/preview/sleeper.black",
  "res:/dx9/scene/preview/soe.black",
  "res:/dx9/scene/preview/talocan.black",
  "res:/dx9/scene/preview/triglavian.black",
  "res:/dx9/scene/showinfo/showinfo_background_amarr_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_ammatar_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_angel_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_caldari_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_deathless_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_edencom_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_gallente_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_guristas_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_interbus_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_jove_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_minmatar_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_morduslegion_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_none_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_ore_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_serpentis_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_soct_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_syndicate_01a.black",
  "res:/dx9/scene/showinfo/showinfo_background_triglavian_01a.black",
  "res:/dx9/scene/showinfo/showinfo_logo_background_01a.black",
  "res:/dx9/scene/showinfo/showinfowindow_lightrig_01a.black",
  "res:/dx9/scene/skinr/academyships_variation/me_academyships_01a.black",
  "res:/dx9/scene/skinr/gizmo/skinr_gizmo_crosshair_01a.black",
  "res:/dx9/scene/skinr/skinr_lightrig_01a.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/env_materialization_01a.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/env_materialization_01a_skinned.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/envbackground_materialization_01a.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/envbackground_materialization_01a_skinned.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/envrig_materialization_01a.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/materialization_ov_01a.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/materialization_ov_01a_reversed.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/materialization_ov_01a_reversed_skinned.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/materialization_ov_01a_skinned.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/materialization_ov_01b.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/materialization_ov_01b_reversed.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/materialization_ov_01b_reversed_skinned.black",
  "res:/dx9/scene/skinr/skinrassetmaterialization/materialization_ov_01b_skinned.black",
  "res:/dx9/scene/starfield/spritestars.black",
  "res:/dx9/scene/starfield/starfieldnebula.black",
  "res:/dx9/scene/starfield/universe.black",
  "res:/dx9/scene/universe/a01_cube.black",
  "res:/dx9/scene/universe/a02_cube.black",
  "res:/dx9/scene/universe/a03_cube.black",
  "res:/dx9/scene/universe/a05_cube.black",
  "res:/dx9/scene/universe/a07_cube.black",
  "res:/dx9/scene/universe/a10_cube.black",
  "res:/dx9/scene/universe/a12_cube.black",
  "res:/dx9/scene/universe/a13_cube.black",
  "res:/dx9/scene/universe/a15_cube.black",
  "res:/dx9/scene/universe/a16_cube.black",
  "res:/dx9/scene/universe/a18_cube.black",
  "res:/dx9/scene/universe/c03_cube.black",
  "res:/dx9/scene/universe/c06_cube.black",
  "res:/dx9/scene/universe/c07_cube.black",
  "res:/dx9/scene/universe/c08_cube.black",
  "res:/dx9/scene/universe/c11_cube.black",
  "res:/dx9/scene/universe/c12_cube.black",
  "res:/dx9/scene/universe/c14_cube.black",
  "res:/dx9/scene/universe/c16_cube.black",
  "res:/dx9/scene/universe/c17_cube.black",
  "res:/dx9/scene/universe/c19_cube.black",
  "res:/dx9/scene/universe/g02_cube.black",
  "res:/dx9/scene/universe/g03_cube.black",
  "res:/dx9/scene/universe/g06_cube.black",
  "res:/dx9/scene/universe/g07_cube.black",
  "res:/dx9/scene/universe/g08_cube.black",
  "res:/dx9/scene/universe/g11_cube.black",
  "res:/dx9/scene/universe/m01_cube.black",
  "res:/dx9/scene/universe/m02_cube.black",
  "res:/dx9/scene/universe/m03_cube.black",
  "res:/dx9/scene/universe/m04_cube.black",
  "res:/dx9/scene/universe/m06_cube.black",
  "res:/dx9/scene/universe/m07_cube.black",
  "res:/dx9/scene/universe/m09_cube.black",
  "res:/dx9/scene/universe/m12_cube.black",
  "res:/dx9/scene/universe/m14_cube.black",
  "res:/dx9/scene/universe/m16_cube.black",
  "res:/dx9/scene/universe/m17_cube.black",
  "res:/dx9/scene/wormholes/wormhole_class_00.black",
  "res:/dx9/scene/wormholes/wormhole_class_01.black",
  "res:/dx9/scene/wormholes/wormhole_class_02.black",
  "res:/dx9/scene/wormholes/wormhole_class_03.black",
  "res:/dx9/scene/wormholes/wormhole_class_04.black",
  "res:/dx9/scene/wormholes/wormhole_class_05.black",
  "res:/dx9/scene/wormholes/wormhole_class_06.black",
  // Interiors (14)
  "res:/graphics/interior/charactercreation/customization.black",
  "res:/graphics/interior/charactercreation/plane/floor.black",
  "res:/graphics/interior/charactercreation/plane/floor1.black",
  "res:/graphics/interior/charactercreation/plane/floor1_res.black",
  "res:/graphics/interior/charactercreation/plane/floor2.black",
  "res:/graphics/interior/charactercreation/plane/floor2_res.black",
  "res:/graphics/interior/charactercreation/plane/floor_res.black",
  "res:/graphics/interior/charactercreation/plane/plane.black",
  "res:/graphics/interior/charactercreation/plane/plane_res.black",
  "res:/graphics/interior/charactercreation/preview.black",
  "res:/graphics/interior/charactercreation/raceselection.black",
  "res:/graphics/interior/charactercreation/raceselection/exports/raceselectionscene.black",
  "res:/graphics/interior/charactersheet/charactersheetcaldari.black",
  "res:/graphics/interior/charactersheet/charactersheetminmatar.black",
  // UI (25)
  "res:/dx9/model/ui/poscursor/poscursor.black",
  "res:/graphics/generic/spline/circle_01a.black",
  "res:/graphics/generic/spline/circle_heavytraffic_01a.black",
  "res:/graphics/generic/spline/circle_heavytraffic_01a_tight.black",
  "res:/graphics/generic/spline/circle_heavytraffic_01a_tight2.black",
  "res:/model/ui/bluelinecube.black",
  "res:/model/ui/linecube.black",
  "res:/model/ui/poscursor.black",
  "res:/model/ui/posglasscube.black",
  "res:/model/ui/probecursor.black",
  "res:/model/ui/probeintersection.black",
  "res:/model/ui/proberange.black",
  "res:/model/ui/proberangecursor.black",
  "res:/model/ui/redglasscube.black",
  "res:/model/ui/yellowglasscube.black",
  "res:/ui/inflight/scancone.black",
  "res:/ui/inflight/tactical/rangesphere.black",
  "res:/ui/inflight/tactical/rangesphereblue.black",
  "res:/ui/inflight/tactical/superweaponcone.black",
  "res:/ui/inflight/tactical/superweaponcylinder.black",
  "res:/ui/inflight/tactical/superweaponslice.black",
  "res:/ui/inflight/tactical/tacticaldarkdisc.black",
  "res:/ui/inflight/tactical/tacticalfalloffgradient.black",
  "res:/ui/inflight/tactical/tacticallineset.black",
  "res:/ui/inflight/tactical/tacticaloptimalgradient.black"
];

/**
 * Every fourth file of the sample, which is also loaded with Initialize: its textures, geometry and effects load too,
 * which makes it the costliest stage.
 */
const INITIALIZED = new Set(PATHS.filter((path, i) => i % 4 === 0));

/** The comparisons known to differ, by file and comparison, each with its reason: a todo naming it. */
const KNOWN = new Map([
  [ "res:/dx9/model/station/air/airs1/effects/fxholobillboards.black", {
    shipped: "registered departure (non-carbon-extensions.md, Non-finite numbers read as 0): the readers zero this file's"
      + " NaN defaultValue, so the writers leave it out as a default value"
  } ]
]);

/**
 * Our SOF's rows: EveChildMesh's and EveChildInstancedMesh's ownedLocatorSets, instanceTransforms and
 * ownOverlayEffects, and the lights of the six attachment sets (EveSpriteSet, EveSpriteLineSet, EveSpotlightSet,
 * EvePlaneSet, EveHazeSet, EveBannerSet). Their types have no case in Carbon's switches, as no type of ours has: the
 * Graph writer writes "Error" for the member and stops that object's members (IRootWriter.cpp:206-217), and the Graph
 * reader refuses the member (IRootReader.cpp:92-97). What is done with them is decided with SOF, outside this work.
 */
const SOF_ROWS = [ "ownedLocatorSets", "instanceTransforms", "ownOverlayEffects", "lights" ];
const SOF_TODO = "held: the Graph writer and reader have no case for one of our SOF's rows (" + SOF_ROWS.join(", ")
  + "), which is decided with SOF, outside this work";

/**
 * The files SOF_ROWS hold, whose Graph text is cut at the row and has no read, so every Graph stage of theirs is held;
 * and how many there are in the sample, so a hold that grows or shrinks fails the counts.
 */
const SOF_HELD = new Set();
const SOF_HELD_COUNT = 833;

/** How many Black comparisons after Graph differed only in zeros' signs, so left their data sections out. */
const SIGNS_ONLY = { count: 0 };

/** The classes the fresh set puts over the library's, which resMan and the stages create by name. */
const FRESH = { BlackReader, BlackWriter, YamlReader, YamlWriter, GraphReader, GraphWriter };

/**
 * A client file's bytes from tools-core's build resources route, which fetches a file its cache lacks; the
 * `/resfiles/` route clientResources reads serves only what tools-core has cached.
 */
async function ReadResource(path)
{
  const answer = await fetch(SERVER + "/eve/" + resources.build + "/resources/" + path.slice("res:/".length));
  if (!answer.ok) throw new Error(path + ": tools-core answered " + answer.status);
  return new Uint8Array(await answer.arrayBuffer());
}

/** A resMan reading the client files through tools-core's build resources route, installed as Blue's. */
async function ResMan()
{
  const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: ReadResource } });
  return configureResourceManager(resMan);
}

/** What the registered BlackWriter writes for `root`. */
function WriteBlack(root)
{
  const writer = BeClasses.CreateInstance("BlackWriter");
  const stream = BeClasses.CreateInstance("MemStream");
  const result = writer.WriteObjectToStream(root, stream);
  // The fresh writer answers null, Carbon's empty result; the library's undefined. A failure is a message.
  assert.ok(result == null, "BlackWriter: " + result);
  const size = stream.GetSize();
  const bytes = stream.LockData(size).slice(0, size);
  stream.UnlockData();
  return bytes;
}

/** What the registered BlackReader reads from `bytes`, without Initialize. */
function ReadBlack(bytes)
{
  const reader = BeClasses.CreateInstance("BlackReader");
  reader.SetDoInitialize(false);
  const root = reader.ReadFromStream(bytes);
  assert.notEqual(root, null, "BlackReader: " + reader.GetErrorMessage());
  return root;
}

/** What the registered YamlWriter writes for `root`. */
function WriteRed(root)
{
  return BeClasses.CreateInstance("YamlWriter").WriteObjectToString(root);
}

/** What the registered YamlReader reads from `text`, without Initialize. */
function ReadRed(text)
{
  const reader = BeClasses.CreateInstance("YamlReader");
  reader.SetDoInitialize(false);
  return reader.CreateObjectFromString(text);
}

/** What the registered GraphWriter writes for `root`. */
function WriteGraph(root)
{
  return BeClasses.CreateInstance("GraphWriter").WriteObjectToString(root);
}

/** What the registered GraphReader reads from `text`, without Initialize. */
function ReadGraph(text)
{
  const reader = BeClasses.CreateInstance("GraphReader");
  reader.SetDoInitialize(false);
  const root = reader.ReadFromStream(Buffer.from(text));
  assert.notEqual(root, null, "GraphReader: " + reader.GetErrorMessage());
  return root;
}

/** Runs one stage of one file as a subtest, and counts it, so a stage that did not run shows in the counts. */
async function Stage(t, counts, stage, path, todo, fn)
{
  counts.set(stage, (counts.get(stage) ?? 0) + 1);
  await t.test(stage + " " + path, { todo }, fn);
}

/** Each stage ran on as many files as it should. */
function Counts(t, counts, expected)
{
  t.diagnostic("stages run: " + [ ...counts ].map(([ stage, count ]) => stage + " " + count).join(", "));
  assert.deepEqual(Object.fromEntries(counts), expected);
}

/**
 * One file's stages with the registered readers and writers: the load through resMan, then Black, Red, and Red to
 * Black, each write, read, write, with B3 against B1; in the fresh pass, the fresh YamlReader on the library's R1,
 * and Graph, write, read, write, with its read written as Black and Red and R1's read written as Graph; then, for a
 * file of INITIALIZED, with Initialize, the load and R1's read, written as Black, and in the fresh pass G1's read
 * against the load's. `library` is the library pass's
 * result for the file in the fresh pass, null in the library pass. Answers what each stage wrote, null where it
 * failed; the objects are not kept.
 */
async function Stages(t, counts, resMan, path, library)
{
  const out = { b1: null, r1: null, b3: null, g1: null, b1i: null, b3i: null };

  let root = null;
  await Stage(t, counts, "load", path, undefined, async t =>
  {
    root = await resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
    assert.notEqual(root, null, "resMan answered null");
    t.diagnostic("root " + getRegisteredClassName(root.constructor));
  });
  if (root === null) return out;

  await Stage(t, counts, "black", path, undefined, () =>
  {
    out.b1 = WriteBlack(root);
    assert.deepEqual(WriteBlack(ReadBlack(out.b1)), out.b1);
  });

  let red = null;
  await Stage(t, counts, "red", path, undefined, () =>
  {
    out.r1 = WriteRed(root);
    red = ReadRed(out.r1);
    assert.equal(WriteRed(red), out.r1);
  });
  if (red !== null) await Stage(t, counts, "red to black", path, undefined, () =>
  {
    out.b3 = WriteBlack(red);
    assert.deepEqual(WriteBlack(ReadBlack(out.b3)), out.b3);
    // Red writes a float as Carbon's `%.7f`, its trailing zeroes trimmed (YamlWriter::WriteFloat), which is not exact
    // for every float; every float in the sample reads back to its own bits, so B3 is B1 byte for byte.
    assert.deepEqual(out.b3, out.b1, "B3 = B1");
  });
  if (library !== null) await Stage(t, counts, "red of the library", path, undefined, () =>
  {
    assert.deepEqual(WriteBlack(ReadRed(library.r1)), library.b3);
  });

  // Graph, in the fresh pass: write, read, write (G1, G2 equal), then every order with Black and Red. Graph carries our
  // rows, which Black and Red do not, but an object read from Black or Red holds them at their defaults, so each
  // format's write is the same whichever format the object was read from. A file held by our SOF's rows is a todo
  // naming them (SOF_TODO) at every Graph stage: its Graph text is cut at the row, so it has no read, and Red's read
  // written as Graph is cut at the same place.
  let graph = null;
  if (library !== null) await Stage(t, counts, "graph", path, undefined, t =>
  {
    out.g1 = WriteGraph(root);
    const reader = BeClasses.CreateInstance("GraphReader");
    reader.SetDoInitialize(false);
    graph = reader.ReadFromStream(Buffer.from(out.g1));
    const error = reader.GetErrorMessage();
    if (graph === null && SOF_ROWS.some(row => error.endsWith("Invalid attribute type: " + row)))
    {
      SOF_HELD.add(path);
      t.todo(SOF_TODO);
    }
    assert.notEqual(graph, null, "GraphReader: " + error);
    assert.deepEqual(TextDifferences(WriteGraph(graph), out.g1), []);
  });
  if (graph !== null)
  {
    // Graph's JSON writes a float's negative zero as 0 (JSON.stringify), an accepted loss (cppctamber, 29 November):
    // after Graph, zeros compare as one value.
    await Stage(t, counts, "graph to black", path, undefined, () =>
    {
      assert.deepEqual(BlackDifferences(WriteBlack(graph), out.b1, true), []);
    });
    await Stage(t, counts, "graph to red", path, undefined, () =>
    {
      assert.deepEqual(TextDifferences(Unsigned(WriteRed(graph)), Unsigned(out.r1)), []);
    });
    // The plan's chain, run as it is named: Black (the load), Graph, Red, Graph, Black.
    await Stage(t, counts, "black, graph, red, graph, black", path, undefined, () =>
    {
      const again = ReadGraph(WriteGraph(ReadRed(WriteRed(graph))));
      assert.deepEqual(TextDifferences(WriteGraph(again), out.g1), []);
      assert.deepEqual(BlackDifferences(WriteBlack(again), out.b1, true), []);
    });
  }
  if (library !== null && red !== null) await Stage(t, counts, "red to graph", path, SOF_HELD.has(path) ? SOF_TODO : undefined, () =>
  {
    assert.deepEqual(TextDifferences(WriteGraph(red), out.g1), []);
  });

  // node:test keeps each subtest's function, and so this scope: the objects are let go here.
  root = null;
  red = null;
  graph = null;

  if (!INITIALIZED.has(path)) return out;

  // With Initialize: the load through resMan (BlackReader doInitialize), and R1 read with YamlReader doInitialize, each
  // written as Black, which holds all of an object's persisted state.
  await Stage(t, counts, "initialized", path, undefined, async () =>
  {
    const initialized = await resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE);
    assert.notEqual(initialized, null, "resMan answered null");
    out.b1i = WriteBlack(initialized);
    const reader = BeClasses.CreateInstance("YamlReader");
    reader.SetDoInitialize(true);
    out.b3i = WriteBlack(reader.CreateObjectFromString(out.r1));
  });

  // In the fresh pass, G1 read with GraphReader doInitialize, written as Black, is the initialized load's (zeros as one).
  if (library !== null && !SOF_HELD.has(path))
  {
    await Stage(t, counts, "initialized graph", path, undefined, () =>
    {
      const reader = BeClasses.CreateInstance("GraphReader");
      reader.SetDoInitialize(true);
      const initialized = reader.ReadFromStream(Buffer.from(out.g1));
      assert.notEqual(initialized, null, reader.GetErrorMessage());
      assert.deepEqual(BlackDifferences(WriteBlack(initialized), out.b1i, true), []);
    });
  }

  // Initialize loads the objects' textures, geometry and effects into resMan, which keeps them (no auto purge): they
  // go with the file, their pending loads cancelled (a controller logs that its load was cancelled).
  resMan.Clear();
  return out;
}

/** One pass over the sample; asserts how many files each stage ran on. */
async function Pass(t, resMan, results, library)
{
  const counts = new Map();
  for (const path of PATHS)
  {
    results.set(path, await Stages(t, counts, resMan, path, library === null ? null : library.get(path)));
  }
  const stages = [ "load", "black", "red", "red to black", ...(library === null ? [] : [ "red of the library", "graph", "red to graph" ]) ];
  const read = PATHS.length - SOF_HELD_COUNT;
  const graphRead = library === null ? {} : { "graph to black": read, "graph to red": read, "black, graph, red, graph, black": read };
  if (library !== null)
  {
    t.diagnostic("held by our SOF's rows: " + SOF_HELD.size + " files");
    t.diagnostic("Black comparisons after Graph that differ only in zeros' signs, data section not compared: " + SIGNS_ONLY.count);
    assert.equal(SOF_HELD.size, SOF_HELD_COUNT, "files held by our SOF's rows");
  }
  const initializedGraph = library === null ? {} : { "initialized graph": [ ...INITIALIZED ].filter(path => !SOF_HELD.has(path)).length };
  Counts(t, counts, {
    ...Object.fromEntries(stages.map(stage => [ stage, PATHS.length ])),
    ...graphRead,
    initialized: INITIALIZED.size,
    ...initializedGraph
  });
}

/** A value, short, for a difference. */
function Show(value)
{
  if (Object.is(value, -0)) return "-0";
  const text = typeof value === "bigint" ? value + "n" : JSON.stringify(value, (key, v) => typeof v === "bigint" ? v + "n" : v);
  return text === undefined ? "undefined" : text.length > 100 ? text.slice(0, 100) + "..." : text;
}

/** A file's records by id. */
function Ids(record, ids = new Map())
{
  if (record !== null && typeof record === "object" && !ArrayBuffer.isView(record))
  {
    if (Object.hasOwn(record, "_id")) ids.set(record._id, record);
    for (const key of Object.keys(record)) Ids(record[key], ids);
  }
  return ids;
}

/**
 * Where two files' records differ, at most 20: a `_ref` is the record it names, `_id` is left out, a record met again
 * must meet the same counterpart both ways, when `ordered` a record's members must come in the same order, and when
 * `unsigned` a zero is a zero whatever its sign.
 */
function RecordDifferences(a, b, ids, ordered, unsigned, path, out, pairs)
{
  for (const [ side, value ] of [ [ 0, a ], [ 1, b ] ])
  {
    if (value !== null && typeof value === "object" && Object.hasOwn(value, "_ref") && !ids[side].has(value._ref))
    {
      out.push(path + ": _ref " + value._ref + " names no record");
      return out;
    }
  }
  if (a !== null && typeof a === "object" && Object.hasOwn(a, "_ref")) a = ids[0].get(a._ref);
  if (b !== null && typeof b === "object" && Object.hasOwn(b, "_ref")) b = ids[1].get(b._ref);
  if (out.length >= 20 || Object.is(a, b) || (unsigned && a === 0 && b === 0)) return out;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null)
  {
    out.push(path + ": " + Show(a) + " / " + Show(b));
    return out;
  }
  if (pairs[0].has(a) || pairs[1].has(b))
  {
    if (pairs[0].get(a) !== b) out.push(path + ": shared with another record");
    return out;
  }
  pairs[0].set(a, b);
  pairs[1].set(b, a);
  const aKeys = Object.keys(a).filter(key => key !== "_id"), bKeys = Object.keys(b).filter(key => key !== "_id");
  if (ordered && !ArrayBuffer.isView(a) && aKeys.join() !== bKeys.join())
  {
    out.push(a._type + " at " + (path || "/") + ": " + aKeys.join() + " / " + bKeys.join());
  }
  for (const key of new Set([ ...aKeys, ...bKeys ]))
  {
    RecordDifferences(a[key], b[key], ids, ordered, unsigned, path + "/" + key, out, pairs);
  }
  return out;
}

/** Where two Black files' records differ, each read with the library's CjsBlackRecordReader. */
function Records(a, b, ordered, unsigned = false)
{
  const recordsA = CjsBlackFormat.readPayload(a).object, recordsB = CjsBlackFormat.readPayload(b).object;
  const ids = [ Ids(recordsA), Ids(recordsB) ];
  return RecordDifferences(recordsA, recordsB, ids, ordered, unsigned, "", [], [ new Map(), new Map() ]);
}

/**
 * A Red text with each float's negative zero written as zero, `%.7f`'s `-0.0` and `%g`'s `-0` (a FLOAT32x4
 * component, YamlWriter's WriteFloatSequence): what is left once Graph's JSON has lost the sign. A float `%.7f`
 * rounds to `-0.0` is changed as well; the Black comparison, whose zeros are exact, still sees its sign.
 */
function Unsigned(text)
{
  return text.replace(/(?<![\w.])-0(\.0)?(?![\d.])/gu, "0$1");
}

/** A Black file's string tables and data (BlackWriter.cpp:72-104). */
function Sections(bytes)
{
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const stringTableDataSize = view.getInt32(8, true);
  const wideAt = 12 + stringTableDataSize;
  const wstringTableDataSize = view.getInt32(wideAt, true);
  return {
    strings: bytes.subarray(12, wideAt),
    wstrings: bytes.subarray(wideAt, wideAt + 4 + wstringTableDataSize),
    data: bytes.subarray(wideAt + 4 + wstringTableDataSize)
  };
}

/**
 * How a fresh Black file differs from the library's: nothing, its records in order, or else which sections. When
 * `unsigned`, a zero is a zero whatever its sign, so records that differ only there are the same, and their data
 * section, which holds the sign, is not compared; the string tables still are.
 */
function BlackDifferences(fresh, library, unsigned = false)
{
  if (Buffer.compare(fresh, library) === 0) return [];
  const records = Records(fresh, library, true, unsigned);
  if (records.length) return records;
  const signsOnly = unsigned && Records(fresh, library, true).length > 0;
  if (signsOnly) SIGNS_ONLY.count++;
  const a = Sections(fresh), b = Sections(library);
  const sections = [ "strings", "wstrings", ...(signsOnly ? [] : [ "data" ]) ].filter(name => Buffer.compare(a[name], b[name]) !== 0);
  return sections.length ? [ "same records; differing sections: " + sections.join(", ") ] : [];
}

/** Where two texts first differ, with the text around it in each, or nothing. Graph's text is one line. */
function TextDifferences(a, b)
{
  if (a === b) return [];
  let i = 0;
  while (a[i] === b[i]) i++;
  const around = text => JSON.stringify(text.slice(Math.max(0, i - 80), i + 80));
  return [ "at " + i + ": " + around(a) + " / " + around(b) ];
}

/** A Red text's document, every key unique, keeping each scalar as written. */
function Document(text)
{
  return parseDocument(text, { schema: "failsafe", keepSourceTokens: true });
}

/** A Red node, as compared: its kind, a scalar's style and text as written, a collection's flow, its anchor. */
function Shape(node)
{
  if (node === null) return "empty";
  if (isAlias(node)) return "*" + node.source;
  const kind = isMap(node) ? "map" : isSeq(node) ? "seq" : node.type + " " + node.srcToken.source;
  return kind + (node.flow ? " flow" : "") + (node.anchor ? " &" + node.anchor : "");
}

/**
 * Where two Red nodes differ, in order, at most 20: each node's shape, a mapping's keys in order with `type` (or a
 * structure list's `structure`) first, and every item. A sequence the library folds across lines is its items, so the
 * fold is not compared.
 */
function Nodes(a, b, path = "", out = [])
{
  if (out.length >= 20) return out;
  if (Shape(a) !== Shape(b))
  {
    out.push(path + ": " + Shape(a) + " / " + Shape(b));
    return out;
  }
  if (!isMap(a) && !isSeq(a)) return out;
  // An object's mapping starts with its type, a structure list's with its structure (YamlWriter.cpp:442-616).
  const first = isMap(a) ? a.items[0].key.value : null;
  if (isMap(a) && first !== "type" && first !== "structure") out.push(path + ": the first key is " + first);
  if (a.items.length !== b.items.length) out.push(path + ": " + a.items.length + " items / " + b.items.length);
  for (let i = 0; i < Math.min(a.items.length, b.items.length); i++)
  {
    if (isMap(a))
    {
      Nodes(a.items[i].key, b.items[i].key, path + "/" + i, out);
      Nodes(a.items[i].value, b.items[i].value, path + "/" + a.items[i].key.value, out);
    }
    else
    {
      Nodes(a.items[i], b.items[i], path + "/" + i, out);
    }
  }
  return out;
}

/** Two Red documents parse with no error, a repeated key included, and their nodes are the same in order. */
function SameRed(fresh, library)
{
  assert.deepEqual(fresh.errors.map(error => error.message), [], "the fresh text");
  assert.deepEqual(library.errors.map(error => error.message), [], "the library's text");
  assert.deepEqual(Nodes(fresh.contents, library.contents), []);
}

/** How many flow sequences a Red text lays across more than one line. */
function Folds(document, text)
{
  let folds = 0;
  visit(document, {
    Seq(key, node)
    {
      if (node.flow && text.slice(node.range[0], node.range[1]).includes("\n")) folds++;
    }
  });
  return folds;
}

/** A line past column 80 that is one double-quoted scalar with no space, after its indent, item dash and key. */
const UNBREAKABLE = /^ *(?:- )?(?:\w+: )?"[^ ]*"$/u;

const library = new Map();
const fresh = new Map();

test("the library's readers and writers: Black, Red, and Red to Black, each write, read, write; with Initialize", { skip: resources.skip ?? false, timeout: 900000 }, async t =>
{
  const resMan = await ResMan();
  for (const [ name, type ] of Object.entries(FRESH))
  {
    assert.notEqual(BeClasses.CreateInstance(name).constructor, type, name + " is the library's");
  }
  await Pass(t, resMan, library, null);
});

test("the fresh readers and writers: Black, Red and Graph, each write, read, write, and in every order; with Initialize", { skip: resources.skip ?? false, timeout: 900000 }, async t =>
{
  const resMan = await ResMan();
  t.after(install());
  for (const [ name, type ] of Object.entries(FRESH))
  {
    assert.equal(BeClasses.CreateInstance(name).constructor, type, name + " is the fresh one");
  }
  await Pass(t, resMan, fresh, library);
});

// The library's YamlWriter lets the yaml package fold a flow sequence past column 80 (`lineWidth: 80`); the fresh one
// folds nothing (`lineWidth: 0`), as YamlWriter.js says. Both write a mapping that is a sequence item as `  - type:`,
// where libyaml with Carbon's indent of 4 writes `-   type:`. Those are measured; any other difference fails.
test("the fresh output against the library's and the shipped files", { skip: resources.skip ?? false, timeout: 900000 }, async t =>
{
  const counts = new Map(), orders = new Map();
  let identical = 0, lines = 0, long = 0, unbreakable = 0, items = 0, folds = 0;
  for (const path of PATHS)
  {
    const a = fresh.get(path), b = library.get(path);
    const known = KNOWN.get(path) ?? {};

    const black = (x, y) => () => assert.deepEqual(BlackDifferences(x, y), []);
    await Stage(t, counts, "black", path, undefined, black(a.b1, b.b1));
    await Stage(t, counts, "red", path, known.red, () =>
    {
      const document = Document(b.r1);
      folds += Folds(document, b.r1);
      SameRed(Document(a.r1), document);
    });
    await Stage(t, counts, "red to black", path, undefined, black(a.b3, b.b3));
    if (INITIALIZED.has(path))
    {
      await Stage(t, counts, "initialized black", path, undefined, black(a.b1i, b.b1i));
      await Stage(t, counts, "initialized red to black", path, undefined, black(a.b3i, b.b3i));
    }

    // The shipped file, the oracle that is not the library: the same records with references resolved, and the same
    // bytes where the members come in the same order.
    await Stage(t, counts, "shipped", path, known.shipped, async t =>
    {
      const file = await ReadResource(path);
      if (Buffer.compare(a.b1, file) === 0)
      {
        identical++;
        return;
      }
      assert.deepEqual(Records(a.b1, file, false), [], "the records, references resolved");
      const differences = Records(a.b1, file, true);
      assert.notDeepEqual(differences, [], "the members come in the shipped order, so the bytes must be the same");
      const classes = new Set(differences.map(difference => difference.slice(0, difference.indexOf(" "))));
      for (const name of classes) orders.set(name, (orders.get(name) ?? 0) + 1);
      t.diagnostic("member order differs: " + [ ...classes ].join(", "));
    });

    const text = a.r1.split("\n");
    lines += text.length - 1;
    for (const line of text)
    {
      if (line.length > 80)
      {
        long++;
        if (UNBREAKABLE.test(line)) unbreakable++;
      }
      if (/^ *- type: /u.test(line)) items++;
    }
  }
  const byClass = [ ...orders ].sort((x, y) => y[1] - x[1]).map(([ name, count ]) => name + " " + count);
  t.diagnostic("shipped: " + identical + " byte for byte; member order differs, by class (files): " + byClass.join(", "));
  t.diagnostic("fresh Red: " + lines + " lines, " + long + " past column 80 (" + unbreakable + " of them one quoted scalar"
    + " with no space), " + items + " mapping items; the library folds " + folds + " flow sequences");
  const stages = [ "black", "red", "red to black", "shipped" ];
  Counts(t, counts, {
    ...Object.fromEntries(stages.map(stage => [ stage, PATHS.length ])),
    "initialized black": INITIALIZED.size,
    "initialized red to black": INITIALIZED.size
  });
});
