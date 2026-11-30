import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import test from "node:test";
import assert from "node:assert/strict";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/global/blueexposure/VarEntry.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { blue } from "../../npm/dist/blue/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";

import { Tr2ShaderOption } from "../../npm/dist/trinity/shader/reflection/Tr2ShaderOption.js";
import { Tr2Effect } from "../../npm/dist/trinity/shader/Tr2Effect.js";
import { Tr2PresentParameters } from "../../npm/dist/trinity/ui/Tr2PresentParameters.js";
import { Tr2PresentParametersAL, Tr2DisplayModeInfo } from "../../npm/dist/trinityal/index.js";
// The Trinity index hands TriDevice its classes, as a host that builds a device loads it.
import "../../npm/dist/trinity/index.js";
import { TriDevice } from "../../npm/dist/trinity/core/device/TriDevice.js";
const { fieldRow, rowsOf } = classRows(ClassInfo);

test("presentation record inherits native AL storage with concrete UI defaults and only its own query entry",()=>{
 const value=blue.classes.CreateInstanceFromName("Tr2PresentParameters"),other=new Tr2PresentParameters();
 assert.equal(Object.getPrototypeOf(Tr2PresentParameters.prototype),Tr2PresentParametersAL.prototype);assert.equal(value.mode.constructor,Tr2DisplayModeInfo);assert.notEqual(value.mode,other.mode);assert.deepEqual([...exposedInterfaces(Tr2PresentParameters)],[ExposureRoot, Tr2PresentParameters]);
 assert.deepEqual([value.backBufferWidth,value.backBufferHeight,value.backBufferCount,value.msaaType,value.msaaQuality,value.swapEffect,value.outputWindow,value.windowed,value.software,value.presentInterval],[0,0,0,0,0,0,null,false,false,1]);
 assert.equal(new Tr2PresentParametersAL().presentInterval,0);assert.equal(value.variableRefreshRateSupported,false);
 const software=fieldRow(Tr2PresentParameters,"software");assert.equal(software.enumType,"trinity.TriDevice.DeviceType");assert.equal(blue.enums.GetEnum(software.enumType),blue.enums.GetEnum("trinity.TriDevice.DeviceType"));assert.equal(blue.enums.GetEnum(software.enumType),TriDevice.DeviceType);
 assert.deepEqual(rowsOf(Tr2PresentParameters).map(field=>field.name),["backBufferWidth","backBufferHeight","windowed","software"]);
 for(const name of ["SetValues","GetValues","Clone","OnEvent","Traverse","GetResources"])assert.equal(name in value,false);
 for(const [field,type]of [["backBufferWidth","uint32"],["backBufferHeight","uint32"],["windowed","boolean"],["software","boolean"]]){const declaration=fieldRow(Tr2PresentParameters,field);assert.equal(VarEntry.typeNameOf(declaration),type);assert.equal(((declaration.flags & EDITFLAGS.PERSIST) !== 0),false);assert.equal(((declaration.flags & EDITFLAGS.READ) !== 0),true);assert.equal(((declaration.flags & EDITFLAGS.WRITE) !== 0),true);}
});

test("presentation dictionary aliases share AL dimensions and remain nonpersistent",()=>{
 const value=new Tr2PresentParameters(),mode=value.mode;DictReader.convertOptionsToCarbon({ skipPersistedAttributesOnly: true }).ReadIRoot(value, {backBufferWidth:800,backBufferHeight:600,windowed:true,software:true});assert.equal(value.mode,mode);assert.deepEqual([mode.width,mode.height],[800,600]);
 mode.width=1024;assert.equal(value.backBufferWidth,1024);const written=CjsGraph.get(value, { full: true, persistOnly: false });assert.deepEqual([written.backBufferWidth,written.backBufferHeight,written.windowed,written.software],[1024,600,true,true]);
 const persisted=CjsGraph.get(value, { full: true, persistOnly:true });for(const field of ["backBufferWidth","backBufferHeight","windowed","software"])assert.equal(Object.hasOwn(persisted,field),false);
});

test("actual device SetPresentation accepts the native record without backend startup",()=>{
 const value=new Tr2PresentParameters(),device=new TriDevice();value.backBufferWidth=640;value.backBufferHeight=480;const window={};value.outputWindow=window;
 try{assert.equal(device.SetPresentation(2,value),true);assert.equal(device.GetPresentParameters(),value);assert.equal(device.GetOutputWindow(),window);assert.equal(device.width,640);assert.equal(device.height,480);assert.equal(device.adapter,2);}
 finally{blue.os.UnregisterForTicks(device,TriDevice.TICK_COOKIE);}
});

test("shader option is a registered plain struct without model or query interfaces",()=>{
 const value=blue.classes.CreateInstanceFromName("Tr2ShaderOption");assert.equal(value.constructor,Tr2ShaderOption);assert.equal(Object.getPrototypeOf(Tr2ShaderOption.prototype),Object.prototype);assert.deepEqual([...exposedInterfaces(Tr2ShaderOption)],[]);
 assert.deepEqual(Object.keys(value),["name","value"]);assert.deepEqual([value.name,value.value],["",""]);
 for(const field of ["name","value"])assert.equal(VarEntry.typeNameOf(fieldRow(Tr2ShaderOption, field)),"string");
 for(const name of ["SetValues","GetValues","Clone","OnEvent","Traverse","GetResources"])assert.equal(name in value,false);assert.equal("from" in Tr2ShaderOption,false);
});

test("authored shader option persistence and SOF hydration remain available",()=>{
 // A record is read, written and copied only through its list's owner.
 const effect=CjsGraph.from("Tr2Effect", {options:[{name:"QUALITY",value:"高"}]}, { initialize: false });
 const serialized=CjsGraph.get(effect, { full: true, persistOnly:true }).options;assert.deepEqual(serialized,[{name:"QUALITY",value:"高"}]);
 const copy=new Tr2Effect();Copier.convertOptionsToCarbon({ allowedOrigins: ClassInfo.valuesOrigins }).CopyTo(effect,copy);assert.deepEqual(copy.options.map(option=>[option.name,option.value]),[["QUALITY","高"]]);
 const hydrated=new Tr2Effect();DictReader.convertOptionsToCarbon({ skipPersistedAttributesOnly: true }).ReadIRoot(hydrated, {options:serialized});assert.equal(hydrated.options[0].constructor,Tr2ShaderOption);assert.equal(hydrated.options[0].value,"高");
 effect.Destruct();copy.Destruct();hydrated.Destruct();
});

test("actual effect options create, update, query and remove the model-free option",()=>{
 const effect=new Tr2Effect();effect.SetOption("QUALITY","LOW");const option=effect.options[0];assert.equal(option.constructor,Tr2ShaderOption);assert.equal(effect.GetOption("QUALITY"),"LOW");
 effect.SetOption("QUALITY","HIGH");assert.equal(effect.options[0],option);assert.equal(option.value,"HIGH");assert.equal(effect.options.length,1);
 const written=CjsGraph.get(effect, { full: true, persistOnly:true });assert.deepEqual(written.options.map(value=>[value.name,value.value]),[["QUALITY","HIGH"]]);
 effect.ResetOption("QUALITY");assert.equal(effect.GetOption("QUALITY"),"");assert.equal(effect.options.length,0);effect.Destruct();
});
