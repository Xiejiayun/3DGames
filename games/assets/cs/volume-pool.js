import * as T from 'three';
import { CELL, SIDE, HEIGHT, MID, LEVEL } from './smoke-space.js';

function noiseVolume() {
  // A local repeating lattice independent of gameplay randomness.
  const size=32, data=new Uint8Array(size**3);
  let seed=13591;
  for(let i=0;i<data.length;i++) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  const map=new T.Data3DTexture(data,size,size,size);
  map.format=T.RedFormat;
  map.magFilter=map.minFilter=T.LinearFilter;
  map.wrapS=map.wrapT=map.wrapR=T.RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

function slices(count) {
  const geometry=new T.BufferGeometry();
  const points=[], indices=[];
  for(let i=0;i<count;i++) {
    const z=(i+.5)/count, j=i*4;
    points.push(-1,-1,z, 1,-1,z, 1,1,z, -1,1,z);
    indices.push(j,j+1,j+2,j,j+2,j+3);
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setIndex(indices);
  geometry.boundingSphere=new T.Sphere(new T.Vector3(),1);
  return geometry;
}

// Far to near, in a single draw. Every layer tests the opaque world depth,
// so a column or a player standing in front stays sharp. Clip the stack at
// the eye instead of letting billboards disappear as the camera enters.
const vertexShader=`
  uniform float layers;
  varying vec3 offset;
  varying vec3 ray;
  varying float thickness;
  void main(){
    vec3 center=modelViewMatrix[3].xyz;
    float radius=length(modelMatrix[0].xyz);
    float span=clamp(radius-center.z-.07,0.,2.*radius);
    float z=position.z*span-radius;
    vec3 delta=vec3(position.xy*sqrt(max(0.,radius*radius-z*z)),z);
    vec3 point=center+delta;
    offset=transpose(mat3(viewMatrix))*delta/radius;
    ray=point/max(.07,-point.z);
    thickness=span/layers;
    gl_Position=projectionMatrix*vec4(point,1.);
  }`;

export class VolumePool {
  constructor(scene,fragmentShader) {
    this.fragmentShader=fragmentShader;
    this.scene=scene;
    this.geometries=new Map();
    this.pool=[];
    this.masks=[];
  }

  mesh(i,count) {
    this.noise??=noiseVolume();
    if(!this.geometries.has(count)) this.geometries.set(count,slices(count));
    const geometry=this.geometries.get(count);
    let mesh=this.pool[i];
    if(!mesh) {
      const material=new T.ShaderMaterial({
        vertexShader,fragmentShader:this.fragmentShader,transparent:true,depthWrite:false,toneMapped:false,
        uniforms:{...this.extraUniforms(),billows:{value:this.noise},age:{value:0},layers:{value:count},
          coverage:{value:this.noise},grid:{value:new T.Vector4(0,0,0,0)}},
      });
      mesh=this.pool[i]=new T.Mesh(geometry,material);
      mesh.visible=false;
      this.scene.add(mesh);
    }
    mesh.geometry=geometry;
    mesh.material.uniforms.layers.value=count;
    return mesh;
  }

  extraUniforms() { return {}; }

  dispose() {
    this.disposed=true;
    for(const geometry of this.geometries.values()) geometry.dispose();
    for(const mesh of this.pool) {
      mesh.removeFromParent();
      mesh.material.dispose();
    }
    for(const mask of this.masks) mask?.dispose();
    this.noise?.dispose();
  }

  bindSpace(i,c,uniforms) {
    const space=c.space, grid=uniforms.grid.value;
    if(!space) {
      grid.w=0;
      uniforms.coverage.value=this.noise;
      return;
    }
    let mask=this.masks[i];
    if(!mask) {
      mask=this.masks[i]=new T.Data3DTexture(space.data,SIDE,HEIGHT,SIDE);
      mask.format=T.RedFormat;
      mask.magFilter=mask.minFilter=T.LinearFilter;
      mask.unpackAlignment=1;
      mask.needsUpdate=true;
    } else if(mask.image.data!==space.data) {
      mask.image.data=space.data;
      mask.needsUpdate=true;
    }
    uniforms.coverage.value=mask;
    grid.set(MID+.5+(c.x-space.x)/CELL,LEVEL+.5+(c.cy-space.y)/CELL,
      MID+.5+(c.z-space.z)/CELL,c.r/CELL);
  }
}
