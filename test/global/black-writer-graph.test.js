import assert from "node:assert/strict";
import test from "node:test";
import { BlackWriter } from "../../npm/dist/blue/formats/black/BlackWriter.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { GraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { MemStream } from "../../npm/dist/blue/io/MemStream.js";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { be, meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { bindListMember } from "../support/listMembers.js";
import { EveSOFDataDecalIndexBuffer } from "../../npm/dist/sof/shared/EveSOFDataDecalIndexBuffer.js";

function write(object)
{
    const output = new MemStream();
    new BlackWriter().WriteObjectToStream(object, output);
    const bytes = output.LockData().slice(0, output.GetSize());
    output.UnlockData();
    return bytes;
}

function compare(red,document,check)
{
  const redReader=new YamlReader();redReader.SetDoInitialize(false);
  const native=redReader.CreateObjectFromString(red);
  const graphReader = new GraphReader();
  graphReader.doInitialize = false;
  const graph = graphReader.CreateObjectFromString(JSON.stringify(document));
  check(native);check(graph);
  const bytes=write(native);assert.deepEqual(write(graph),bytes);
  const blackReader=new BlackReader();blackReader.SetDoInitialize(false);
  const restored=blackReader.ReadFromStream(bytes);
  assert.notEqual(restored,null,blackReader.GetErrorMessage());check(restored);
}

test("independent Red and Graph inputs become the same Black scalar/reference bytes",()=>
{
  class BlackInputLeaf extends IRoot { name=""; value=0; }
  meta.decorateField(BlackInputLeaf,"name",type.string);meta.decorateField(BlackInputLeaf,"value",type.uint32);
  be.define({name:"BlackInputLeaf",inherit:[IRoot],members:[[be.ATTR,"name",be.PERSIST],[be.ATTR,"value",be.PERSIST]]})(BlackInputLeaf);
  class BlackInputRoot extends IRoot { left=null; right=null; weight=0; items=new BlueList(); constructor(){super();bindListMember(this.items,BlackInputRoot,"items");} }
  for(const [name,declaration] of Object.entries({left:type.rootRef(),right:type.rootRef(),weight:type.float32,items:type.list("BlackInputLeaf")}))meta.decorateField(BlackInputRoot,name,declaration);
  be.define({name:"BlackInputRoot",inherit:[IRoot],members:["left","right","weight","items"].map(name=>[be.ATTR,name,be.PERSIST])})(BlackInputRoot);
  compare("type: BlackInputRoot\nleft: &leaf\n  type: BlackInputLeaf\n  name: shared\n  value: 4294967295\nright: *leaf\nweight: 0.25\nitems: [*leaf]\n",
    {_type:"BlackInputRoot",weight:.25,left:{_type:"BlackInputLeaf",_id:"leaf",name:"shared",value:4294967295},right:{_ref:"leaf"},items:[{_ref:"leaf"}]},
    value=>{assert.equal(value.constructor,BlackInputRoot);assert.equal(value.left,value.right);assert.equal(value.items[0],value.left);assert.equal(value.left.name,"shared");assert.equal(value.left.value,4294967295);assert.equal(value.weight,.25);});
});

test("independent Red and Graph packed records become the same native Black layout",()=>
{
  class BlackInputRow { name=""; number=0; vector=new Float32Array(4); }
  for(const [name,declaration] of Object.entries({name:meta.struct.SHAREDSTRING_1(0),number:meta.struct.UINT32_1(8),vector:meta.struct.FLOAT32_4(12)}))meta.decorateField(BlackInputRow,name,declaration);
  meta.struct.define({size:32})(BlackInputRow);meta.define(BlackInputRow,{name:"BlackInputRow"});
  class BlackInputPacked extends IRoot { rows=new BlueStructureList(BlackInputRow); }
  meta.decorateField(BlackInputPacked,"rows",type.structList("BlackInputRow"));
  be.define({name:"BlackInputPacked",inherit:[IRoot],members:[[be.ATTR,"rows",be.PERSIST]]})(BlackInputPacked);
  compare('type: BlackInputPacked\nrows:\n  structure: [[name, 5, 0], [number, 10, 8], [vector, 100, 12]]\n  items: [["record", 4294967295, [1, 2, 3, 4]]]\n',
    {_type:"BlackInputPacked",rows:{structure:[["name",5,0],["number",10,8],["vector",100,12]],items:[["record",4294967295,[1,2,3,4]]]}},
    value=>{assert.equal(value.rows.length,1);assert.equal(value.rows[0].constructor,BlackInputRow);assert.equal(value.rows[0].name,"record");assert.equal(value.rows[0].number,4294967295);assert.deepEqual(Array.from(value.rows[0].vector),[1,2,3,4]);});
});

test("Red base64 and Graph base64 reach one native decal binary writer",()=>
{
  const values=[0,65536,4294967295],buffer=Buffer.alloc(values.length*4);
  values.forEach((value,index)=>buffer.writeUInt32LE(value,index*4));
  compare(`type: EveSOFDataDecalIndexBuffer\nindexBuffer: !!binary ${buffer.toString("base64")}\n`,
    {_type:"EveSOFDataDecalIndexBuffer",indexBuffer:buffer.toString("base64")},
    value=>{assert.equal(value.constructor,EveSOFDataDecalIndexBuffer);assert.deepEqual(Array.from(value.indexBuffer),values);});
});
