// Release Brotli's WASM heap once both responses have been handed to Godot.
import decoder from './decoder/index.js'
self.onmessage=async({data:{file,packed}})=>{
 try{
  const raw=(await decoder).decompress(packed)
  self.postMessage({file,raw},[raw.buffer])
 }catch(e){self.postMessage({file,error:String(e)})}
}
