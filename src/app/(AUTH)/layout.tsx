import React from "react";

const AuthLayout = ({ children }: { children: React.ReactNode }) => {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#f5f1ed] to-[#e8e3dd]">
      {children}
    </div>
  );
};

export default AuthLayout;
