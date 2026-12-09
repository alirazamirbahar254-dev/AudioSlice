import { useState, useRef} from 'react'

function AudioUpload({setFile}){
    const [upload, setUpload] = useState(null)
    const fileInput = useRef(null);
return (
<>
<div className="w-full min-w-0">
<div className="mt-4 flex h-10 min-w-0 items-center justify-center overflow-hidden">
    {upload && <p className="min-w-0 max-w-64 truncate rounded-md bg-slate-700 px-3 py-1 text-sm font-medium text-white" title={upload.name}>{upload.name}</p>}
</div>

<div className="w-full min-w-0 mt-6 p-8 border-2 border-gray-300 border-dashed rounded-xl bg-slate-50 text-center mb-6">

    <input 
    ref={fileInput}
    type='file'
    accept='audio/*'
    hidden
    onChange={(e) => {
    const selectedFile = e.target.files?.[0] ?? null;
    setUpload(selectedFile);
    setFile(selectedFile);
}}    />

<button className="inline-flex cursor-pointer select-none items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-18 py-3 text-base font-semibold text-white shadow-md transition-all duration-200 hover:from-blue-700 hover:to-violet-700 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
onClick={() => {
    fileInput.current.click()
}}
>
    
<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0L7 9m5-5 5 5M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
</svg>
Choose Audio File
</button>
</div>
</div>
</>
)
}

export default AudioUpload