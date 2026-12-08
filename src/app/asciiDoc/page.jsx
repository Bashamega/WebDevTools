"use client";

import { useRef, useState } from "react";
import CodeEditor from "./components/Editor";
import { NavBar } from "../../components/navbar";
import { convert } from "@asciidoctor/core";

export default function AsciiDocEditor() {
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [value, setValue] = useState("");
  const [HTML, setHTML] = useState("");
  const latestInput = useRef("");

  const toggleTheme = () => {
    setIsDarkMode(!isDarkMode);
  };

  const handleChange = async (val) => {
    latestInput.current = val;
    setValue(val);
    const html = await convert(val);
    // Skip results that a newer keystroke has already superseded.
    if (latestInput.current === val) setHTML(html);
  };

  return (
    <div
      className={`h-screen overflow-hidden ${
        isDarkMode ? "bg-gray-900 text-gray-400" : "bg-white text-gray-800"
      }`}
    >
      <NavBar
        title={"Ascii Doc Editor"}
        isDarkMode={isDarkMode}
        toggleTheme={toggleTheme}
      />
      <div className="flex h-full">
        <CodeEditor
          theme={isDarkMode ? "vs-dark" : "vs-light"}
          value={value}
          onChange={handleChange}
          className="w-1/2 h-full"
        />
        <div
          dangerouslySetInnerHTML={{ __html: HTML }}
          className="p-10 w-1/2 h-full overflow-auto"
        ></div>
      </div>
    </div>
  );
}
