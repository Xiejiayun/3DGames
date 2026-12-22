import * as T from 'three';

// Stamps live in the scoring plane's local metres. Drawing them in the
// face shader clips them at the rim and costs no extra draw or depth bias.
const capacity=4, blank=new Float32Array(capacity*4);
const vertexShader=`
  #include <fog_pars_vertex>
  varying vec2 point;
  varying vec2 tex;
  void main(){
    point=position.xy;
    tex=uv;
    vec4 mvPosition=modelViewMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }`;
const fragmentShader=`
  #include <fog_pars_fragment>
  varying vec2 point;
  varying vec2 tex;
  uniform sampler2D paint;
  uniform vec4 hits[${capacity}];
  uniform float now;
  uniform bool still;
  void main(){
    vec3 color=texture2D(paint,tex).rgb;
    float aa=max(.0006,.56*max(length(dFdx(point)),length(dFdy(point))));
    for(int i=0;i<${capacity};i++){
      vec4 hit=hits[i];
      if(hit.w==0.) continue;
      vec2 p=point-hit.xy;
      float d=length(p);
      if(d>.09+aa) continue;
      float age=clamp((now-hit.z)/.38,0.,1.);
      if(age<1.){
        float radius=still?.056:mix(.045,.075,age);
        float band=1.-smoothstep(.009-aa,.009+aa,abs(d-radius));
        color=mix(color,vec3(1.,.84,.49),band*(still?.48:.95)*(1.-age*age));
      }
      // A recessed centre, a torn paint edge and a bevel lit from above.
      if(d<.035+aa){
        vec2 n=p/max(.0001,d);
        float edge=.025+.003*sin(6.*n.x+hit.w)*cos(9.*n.y-hit.w);
        float bevel=1.-smoothstep(edge-aa,edge+aa,d);
        float pit=1.-smoothstep(.015-aa,.015+aa,d);
        float light=clamp(.52+.32*n.x-.43*n.y,0.,1.);
        vec3 steel=mix(vec3(.04,.047,.062),vec3(.83,.87,.91),light);
        color=mix(color,steel,bevel);
        color=mix(color,vec3(.007,.011,.019),pit);
      }
    }
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

export class PlatePaint {
  constructor(motion) {
    this.motion=motion;
    this.now={value:0};
    this.still={value:motion.matches};
    this.lanes=[];
    this.faces=[];
  }

  bind(mesh,lane,map,active) {
    const hits=this.lanes[lane]??={value:blank};
    mesh.material=new T.ShaderMaterial({
      vertexShader,fragmentShader,fog:!active,toneMapped:false,
      uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),
        paint:{value:map},hits,now:this.now,still:this.still},
    });
    this.faces.push({mesh,lane,map,active});
    return mesh;
  }

  reset() {
    this.marks=this.lanes.map(()=>blank);
    this.count=0;
    this.seek(this.marks,0);
  }

  // Only the struck lane changes. The tape can hold the old references,
  // including marks that predate the first frame of a saved exchange.
  strike({lane,side,height},time) {
    const buffer=this.marks[lane].slice();
    buffer.copyWithin(0,4);
    buffer.set([side,height,time,1+(this.count++*2.4)%6.28],buffer.length-4);
    this.marks=this.marks.slice();
    this.marks[lane]=buffer;
  }

  seek(marks,time) {
    this.now.value=time;
    this.still.value=this.motion.matches;
    for(let i=0;i<this.lanes.length;i++) this.lanes[i].value=marks[i];
  }

  copyTo(nodes,targets) {
    const copy=new PlatePaint(this.motion);
    for(const {mesh,lane,map,active} of this.faces)
      copy.bind(targets[nodes.indexOf(mesh)],lane,map,active);
    return copy;
  }

  dispose() {
    for(const {mesh} of this.faces) mesh.material.dispose();
  }
}
