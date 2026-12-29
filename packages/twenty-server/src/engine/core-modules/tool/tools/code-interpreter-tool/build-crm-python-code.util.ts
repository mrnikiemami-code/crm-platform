import { CRM_MCP_HELPER } from 'src/engine/core-modules/tool/tools/code-interpreter-tool/twenty-mcp-helper.const';

// Only explicit legacy references opt a fresh Python session into the
// compatibility names. Never rewrite the user's source or stored history.
const LEGACY_PYTHON_REFERENCE =
  /\b(?:twenty|TwentyMCP|TWENTY_SERVER_URL|TWENTY_API_TOKEN)\b/;

// A saved cell may have defined a function that uses the old names later.
// Keep compatibility within that session and refresh its credentials on each
// execution. Fresh CRM-only sessions receive no legacy aliases. Preserve an
// unrelated variable/class the user has assigned to either old global name.
const buildLegacyBindings = (hasLegacyReference: boolean): string => `
def _crm_refresh_legacy_bindings(explicit):
    def is_default_helper(existing):
        cls = existing if isinstance(existing, type) else type(existing)
        return (cls.__name__ in ('TwentyMCP', 'CRMHelper') and
                (cls.__doc__ or '').startswith(('Helper for calling Twenty tools', 'Helper for calling CRM tools')))
    aliases = [('twenty', crm), ('TwentyMCP', CRMHelper)]
    active = (explicit or globals().get('_crm_legacy_session') is True or
              any(is_default_helper(globals().get(name)) for name, _ in aliases))
    if not active:
        os.environ.pop('TWENTY_SERVER_URL', None)
        os.environ.pop('TWENTY_API_TOKEN', None)
        return
    globals()['_crm_legacy_session'] = True
    for name, value in aliases:
        if name not in globals() or is_default_helper(globals().get(name)):
            globals()[name] = value
    os.environ['TWENTY_SERVER_URL'] = os.environ['CRM_SERVER_URL']
    os.environ['TWENTY_API_TOKEN'] = os.environ['CRM_API_TOKEN']
_crm_refresh_legacy_bindings(${hasLegacyReference ? 'True' : 'False'})
del _crm_refresh_legacy_bindings
`;

export const buildCrmPythonCode = (code: string): string =>
  CRM_MCP_HELPER +
  '\n' +
  buildLegacyBindings(LEGACY_PYTHON_REFERENCE.test(code)) +
  '\n' +
  code;
