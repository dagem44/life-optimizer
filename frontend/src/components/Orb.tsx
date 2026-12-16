import { useEffect, useRef } from "react";
import { calm } from "../three/human.ts";

const FRAG = `precision highp float;
uniform vec2 r; uniform float t, e;
vec3 hash(vec3 p){ p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))); return -1.+2.*fract(sin(p)*43758.5453); }
float noise(vec3 p){ vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
 return mix(mix(mix(dot(hash(i),f),dot(hash(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),mix(dot(hash(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(hash(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
 mix(mix(dot(hash(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(hash(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),mix(dot(hash(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(hash(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }
void main(){
 vec2 p=(gl_FragCoord.xy*2.-r)/min(r.x,r.y); float a=atan(p.y,p.x), d=length(p);
 float edge=.6+.07*noise(vec3(cos(a)*1.4,sin(a)*1.4,t*.5))*(1.+e*2.2)+.02*sin(t*1.3);
 float body=smoothstep(edge+.015,edge-.015,d);
 float z=sqrt(max(0.,edge*edge-d*d))/edge; vec3 n=vec3(p/edge,z);
 float f1=noise(n*1.7+vec3(0,t*.28,t*.16)), f2=noise(n*3.1+f1*1.8-vec3(t*.22,0,t*.1)+e*t*.1);
 vec3 lagoon=vec3(.31,.94,.8), pink=vec3(1.,.33,.48), mango=vec3(1.,.7,.28), deep=vec3(.03,.2,.28);
 vec3 c=mix(deep,lagoon,smoothstep(-.35,.4,f1)); c=mix(c,pink,smoothstep(.02,.42,f2)); c=mix(c,mango,smoothstep(.16,.55,f1+f2*.7));
 float rim=pow(1.-z,2.6); c+=rim*mix(lagoon,pink,.5+.5*sin(a*2.+t*.6))*.85; c+=pow(max(0.,dot(n,normalize(vec3(-.45,.6,.75)))),26.)*.75;
 float halo=(1.-body)*exp(-(d-edge)*(5.2-e*1.6))*(.42+.25*e)*smoothstep(1.,.72,d);
 vec3 h=mix(lagoon,pink,.5+.5*sin(a+t*.4));
 gl_FragColor=vec4(c*body+h*halo, body+halo);
}`;

/** The AI's body: a living light. `energy` runs from 0 (resting) to 1 (thinking hard). */
export function Orb({ size, energy = 0 }: { size: number; energy?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const target = useRef(energy);
  target.current = energy;
  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true });
    if (!gl) return;
    const compile = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, "attribute vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }"));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(program, n);
    const [ur, ut, ue] = [u("r"), u("t"), u("e")];
    let frame = 0, last = 0, clock = 4, now = target.current;
    const draw = (ms: number) => {
      const dt = Math.min(0.05, (ms - last) / 1000);
      last = ms;
      now += (target.current - now) * Math.min(1, dt * 3);
      clock += dt * (1 + now * 2.4);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(ur, canvas.width, canvas.height);
      gl.uniform1f(ut, clock);
      gl.uniform1f(ue, now);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!calm()) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  const px = Math.round(size * Math.min(2, devicePixelRatio));
  return <canvas ref={ref} width={px} height={px} style={{ width: size, height: size }} aria-hidden="true" className="orb" />;
}
