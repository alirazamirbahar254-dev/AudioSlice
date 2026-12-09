import { useState } from 'react'
import Header from './components/Header'
import AudioUpload from './components/audioupload'
import SplitSettings from './components/Splitsettings'

function App() {
  const [file, setFile] = useState(null);
  const [fileVersion, setFileVersion] = useState(0);

  const handleFileChange = (nextFile) => {
    setFile(nextFile);
    setFileVersion((version) => version + 1);
  };

  return (
   <>
  <div className='w-full min-w-0 max-w-[30rem] mx-auto min-h-screen p-6 flex flex-col gap-1'>
    
    <Header />
    <AudioUpload setFile={handleFileChange} />
    <SplitSettings key={fileVersion} file={file} />

  </div>
    </>
  )
}

export default App
